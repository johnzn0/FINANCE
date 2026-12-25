import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ids, installFakeSupabase, seed, TODAY } from './fake-supabase'

const SEGUNDA = '00000000-0000-4000-8000-00000000a009'
const INTER = '00000000-0000-4000-8000-0000000000d9'

/** Duas contas com cartão (Nubank → Conta corrente, Inter → Segunda conta) e o vale, sem cartão. */
async function setup(page: Page, opts: { unlinked?: boolean } = {}) {
  const state = seed({ withCard: true })
  state.wallets.push({ id: SEGUNDA, family_id: ids.family, name: 'Segunda conta', kind: 'bank_account', visibility: 'private', owner_id: ids.user, archived_at: null, created_at: '2026-01-04T00:00:00Z' })
  state.cards.push({ id: INTER, family_id: ids.family, name: 'Inter', label: null, closing_day: 3, due_day: 20, limit_cents: null, visibility: 'private', owner_id: ids.user, default_wallet_id: opts.unlinked ? null : SEGUNDA, archived_at: null })
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00-03:00`))
  await installFakeSupabase(page, state)
  return state
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}

async function buy(page: Page, cardId: string, description: string, value: string, installments: string, date: string, category?: string) {
  await page.goto(`/cartoes/${cardId}`)
  await page.getByRole('button', { name: 'Nova compra' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Descrição').fill(description)
  await dialog.getByLabel('Valor total da compra').fill(value)
  await dialog.getByLabel('Parcelas').fill(installments)
  await dialog.getByLabel('Data da compra').fill(date)
  if (category) await dialog.getByLabel('Categoria').selectOption({ label: category })
  await dialog.getByRole('button', { name: 'Registrar' }).click()
  await expect(dialog).toBeHidden()
}

const expenses = (page: Page) => page.locator('p', { hasText: /^Despesas$/ }).locator('xpath=following-sibling::p[1]')
/** No celular os filtros ficam atrás de "Filtrar"; em telas maiores estão sempre à vista. */
async function filter(page: Page, by: string, label: string) {
  await page.getByRole('heading', { name: 'Histórico', level: 1 }).waitFor()
  const button = page.getByRole('button', { name: /^Filtrar/ })
  if ((await button.isVisible()) && (await button.getAttribute('aria-expanded')) === 'false') await button.click()
  await page.getByLabel(by).selectOption({ label })
}
const wallet = (page: Page, label: string) => filter(page, 'Filtrar por carteira', label)
const row = (page: Page, text: string) => page.getByRole('listitem').filter({ hasText: text })

test('compra à vista e parcelada aparecem na conta de cada cartão; saldo não muda; pagar a fatura não duplica', async ({ page }) => {
  const state = await setup(page)
  // Inter fecha dia 3 e vence dia 20: comprado em 01/12 cai na fatura de dezembro
  await buy(page, INTER, 'Fone', '80,00', '1', '2026-12-01')
  await buy(page, INTER, 'Sofá', '600,00', '6', '2026-12-02')
  expect(state.transactions).toHaveLength(3) // nenhuma compra virou lançamento de carteira

  await page.goto('/carteiras')
  await expect(row(page, 'Segunda conta')).toContainText('0,00') // comprar não mexe no saldo

  await page.goto('/historico')
  await expect(expenses(page)).toHaveText(/600,00/) // 120 padaria + 300 farmácia + 80 fone + 100 sofá (1/6)
  await wallet(page, 'Segunda conta')
  await expect(row(page, 'Fone')).toContainText(/Cartão\s*Inter · À vista/)
  await expect(row(page, 'Sofá')).toContainText(/Cartão\s*Inter · 1\/6/)
  await expect(page.getByText('Farmácia')).toHaveCount(0)
  await expect(expenses(page)).toHaveText(/180,00/)
  await axe(page)

  await wallet(page, 'Conta corrente')
  await expect(row(page, 'Farmácia')).toContainText(/Cartão\s*Nubank · À vista/)
  await expect(page.getByText('Fone')).toHaveCount(0)
  await expect(expenses(page)).toHaveText(/420,00/)

  await wallet(page, 'Vale-alimentação') // sem cartão: não mostra compra de ninguém
  await expect(page.getByText('Crédito do vale')).toBeVisible()
  await expect(page.getByText('Farmácia')).toHaveCount(0)
  await expect(page.getByText('Fone')).toHaveCount(0)
  await expect(expenses(page)).toHaveText(/R\$\s0,00/)

  // cada parcela no mês da sua fatura
  await page.getByRole('button', { name: 'Próximo mês' }).click()
  await wallet(page, 'Segunda conta')
  await expect(row(page, 'Sofá')).toContainText('2/6')
  await expect(page.getByText('Fone')).toHaveCount(0)

  // pagar a fatura: o saldo cai e a despesa continua a mesma
  await page.goto(`/cartoes/${INTER}/faturas/2026-12`)
  await page.getByRole('button', { name: 'Pagar fatura' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Pagar com a carteira')).toHaveValue(SEGUNDA)
  await dialog.getByRole('button', { name: 'Continuar' }).click()
  await dialog.getByRole('button', { name: 'Confirmar pagamento' }).click()
  await expect(dialog).toBeHidden()
  await page.goto('/carteiras')
  await expect(row(page, 'Segunda conta')).toContainText('180,00')
  await page.goto('/historico')
  await wallet(page, 'Segunda conta')
  await expect(page.getByText(/Pagamento de fatura · Segunda conta/)).toBeVisible()
  await expect(expenses(page)).toHaveText(/180,00/)
})

test('visão geral lista a compra do cartão; o histórico avisa o que entra nas próximas faturas', async ({ page }) => {
  await setup(page)
  await buy(page, ids.card, 'Tênis', '300,00', '3', TODAY)
  await page.goto('/')
  const latest = page.getByRole('list', { name: 'Últimas movimentações' })
  await expect(latest.getByRole('listitem').filter({ hasText: 'Farmácia' })).toContainText(/Cartão\s*Nubank · À vista/)
  await axe(page)

  await page.goto('/historico')
  await expect(page.getByText('1 compra entra em uma próxima fatura')).toBeVisible()
  await page.getByRole('button', { name: 'Ver janeiro de 2027' }).click()
  await expect(row(page, 'Tênis')).toContainText('1/3')
})

test('cartão sem conta: o histórico avisa e dá para vincular na hora', async ({ page }) => {
  const state = await setup(page, { unlinked: true })
  await buy(page, INTER, 'Fone', '80,00', '1', '2026-12-01')
  await page.goto('/historico')
  await expect(page.getByText('Fone')).toBeVisible() // em "Todas as carteiras" sempre aparece
  await wallet(page, 'Segunda conta')
  await expect(page.getByText('Fone')).toHaveCount(0)
  await axe(page)
  await page.getByRole('link', { name: 'Vincular Inter' }).click()
  await page.getByRole('button', { name: 'Vincular conta' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(dialog.getByText('Escolha a conta que paga a fatura.')).toBeVisible() // duas contas: não adivinha
  await dialog.getByLabel('Conta que paga a fatura').selectOption(SEGUNDA)
  await dialog.getByRole('button', { name: 'Salvar' }).click()
  await expect(dialog).toBeHidden()
  expect(state.cards.find((c) => c.id === INTER)!.default_wallet_id).toBe(SEGUNDA)
  await page.goto('/historico')
  await wallet(page, 'Segunda conta')
  await expect(page.getByText('Fone')).toBeVisible()
})

test('categoria própria: criar, usar no lançamento e no cartão, filtrar, arquivar e restaurar', async ({ page }) => {
  await setup(page)
  await page.goto('/conta')
  await page.getByRole('link', { name: /Categorias/ }).click()
  await expect(page.getByRole('heading', { name: 'Categorias', level: 1 })).toBeVisible()
  await axe(page)

  await page.getByRole('button', { name: 'Nova' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome').fill('mercado')
  await dialog.getByRole('button', { name: 'Criar' }).click()
  await expect(dialog.getByText('Já existe uma categoria desse tipo com esse nome.')).toBeVisible()
  await dialog.getByLabel('Nome').fill('Academia')
  await dialog.locator('label', { has: page.getByRole('radio', { name: 'Academia' }) }).click()
  await dialog.locator('label', { has: page.getByRole('radio', { name: 'Violeta' }) }).click()
  await axe(page)
  await dialog.getByRole('button', { name: 'Criar' }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole('button', { name: /Academia/ })).toBeVisible()

  await buy(page, INTER, 'Plano anual', '120,00', '2', '2026-12-01', 'Academia')
  await page.goto('/historico')
  await page.getByRole('button', { name: 'Novo lançamento' }).first().click()
  const sheet = page.getByRole('dialog')
  await sheet.getByLabel('Valor').fill('15,00')
  await sheet.getByLabel('Descrição').fill('Aula avulsa')
  await sheet.getByLabel('Categoria').selectOption({ label: 'Academia' })
  await sheet.getByRole('button', { name: 'Registrar despesa' }).click()
  await expect(sheet).toBeHidden()

  await filter(page, 'Filtrar por categoria', 'Academia')
  await expect(row(page, 'Plano anual')).toContainText('Academia')
  await expect(row(page, 'Aula avulsa')).toContainText('Academia')
  await expect(page.getByText('Padaria')).toHaveCount(0)
  await expect(expenses(page)).toHaveText(/75,00/) // 60,00 (1/2 no cartão) + 15,00
  await axe(page)

  await page.goto('/conta/categorias')
  await page.getByRole('button', { name: /Academia/ }).click()
  await page.getByRole('button', { name: 'Arquivar categoria' }).click()
  await page.getByRole('button', { name: 'Arquivar', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('button', { name: /Academia/ })).toHaveCount(0)

  // arquivada: some das opções novas, mas a compra antiga continua com ela
  await page.goto(`/cartoes/${INTER}`)
  await page.getByRole('button', { name: 'Nova compra' }).click()
  await expect(page.getByRole('dialog').getByLabel('Categoria').locator('option', { hasText: 'Academia' })).toHaveCount(0)
  await page.goto('/historico')
  await expect(row(page, 'Plano anual')).toContainText('Academia')

  await page.goto('/conta/categorias')
  await page.getByRole('button', { name: 'Ver arquivadas (1)' }).click()
  await page.getByRole('button', { name: /Academia/ }).click()
  await page.getByRole('button', { name: 'Restaurar categoria' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('button', { name: /Academia/ })).toBeVisible()
})
