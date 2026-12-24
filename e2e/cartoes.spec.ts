import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ids, installFakeSupabase, seed, TODAY } from './fake-supabase'
import type { FakeState } from './fake-supabase'

async function setup(page: Page, opts: { withCard?: boolean } = {}) {
  const state = seed(opts)
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00-03:00`))
  await installFakeSupabase(page, state)
  return state
}

/** Sem violações do axe (WCAG 2.1 A/AA). Mostra as regras quebradas na mensagem, se houver. */
async function expectNoA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}

const lastCall = (s: FakeState, name: string) => [...s.rpcCalls].reverse().find((c) => c.name === name)?.args

test('sem cartão: estado vazio real e cadastro de um cartão', async ({ page }) => {
  const state = await setup(page)
  await page.goto('/cartoes')
  await expect(page.getByRole('heading', { name: 'Cartões', level: 1 })).toBeVisible()
  await expect(page.getByText(/nenhum cartão/i)).toBeVisible()
  await expectNoA11yViolations(page)

  await page.getByRole('button', { name: /cadastrar|novo cartão/i }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expectNoA11yViolations(page)
  await dialog.getByLabel('Nome').fill('Inter')
  await dialog.getByLabel('Dia do fechamento').selectOption('3')
  await dialog.getByLabel('Dia do vencimento').selectOption('10')
  // vale-alimentação não aparece como carteira padrão de pagamento
  await expect(dialog.getByLabel('Conta que paga a fatura').locator('option', { hasText: 'Vale-alimentação' })).toHaveCount(0)
  await expect(dialog.getByLabel('Conta que paga a fatura')).toHaveValue(ids.conta) // única conta bancária: já vem escolhida
  await dialog.getByRole('button', { name: /salvar|cadastrar|criar/i }).click()

  await expect(page).toHaveURL(/\/cartoes\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Inter', level: 1 })).toBeVisible()
  await expect(page.getByText('Nenhuma compra neste cartão ainda.')).toBeVisible()
  expect(lastCall(state, 'create_card')).toMatchObject({ p_name: 'Inter', p_closing_day: 3, p_due_day: 10, p_visibility: 'private', p_default_wallet_id: ids.conta })
  expect(lastCall(state, 'create_card')?.p_client_request_id).toBeTruthy()
  await expectNoA11yViolations(page)
})

test('compra parcelada: prévia das parcelas e meses antes de salvar; saldo da carteira não muda', async ({ page }) => {
  const state = await setup(page, { withCard: true })
  await page.goto(`/cartoes/${ids.card}`)
  await expect(page.getByRole('heading', { name: 'Nubank', level: 1 })).toBeVisible()
  await expectNoA11yViolations(page)

  await page.getByRole('button', { name: 'Nova compra' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Descrição').fill('Notebook')
  await dialog.getByLabel('Valor total da compra').fill('1.000,01')
  await dialog.getByLabel('Parcelas').fill('3')
  // Compra hoje (14/12, antes do fechamento 25/12) → 1ª parcela na fatura de janeiro; centavo que sobra na 1ª
  const preview = dialog.getByRole('list').filter({ hasText: '1/3' })
  await expect(preview.getByRole('listitem')).toHaveCount(3)
  await expect(preview.getByRole('listitem').nth(0)).toContainText('janeiro de 2027')
  await expect(preview.getByRole('listitem').nth(0)).toContainText('333,35')
  await expect(preview.getByRole('listitem').nth(2)).toContainText('março de 2027')
  await expect(preview.getByRole('listitem').nth(2)).toContainText('333,33')
  await expect(dialog.getByText(/Nenhum saldo de carteira muda agora/)).toBeVisible()
  await expectNoA11yViolations(page)

  const balanceBefore = state.transactions.length
  await dialog.getByRole('button', { name: 'Registrar' }).click()
  await expect(dialog).toBeHidden()
  expect(lastCall(state, 'create_card_purchase')).toMatchObject({ p_card_id: ids.card, p_total_cents: 100001, p_installments_count: 3, p_kind: 'purchase' })
  expect(state.transactions.length).toBe(balanceBefore) // compra no cartão não cria lançamento de carteira
  await expect(page.getByRole('link', { name: /janeiro de 2027/ })).toContainText('533,35') // 200,00 da geladeira + 333,35
})

test('pagar fatura: escolhe carteira (sem vale), confirma, fatura fica paga e o pagamento é neutro no histórico', async ({ page }) => {
  const state = await setup(page, { withCard: true })
  await page.goto(`/cartoes/${ids.card}/faturas/2026-12`)
  await expect(page.getByRole('heading', { name: 'Fatura de dezembro de 2026' })).toBeVisible()
  await expect(page.getByText('Vencida').first()).toBeVisible()
  await expect(page.getByText('Farmácia')).toBeVisible()
  await expectNoA11yViolations(page)

  await page.getByRole('button', { name: 'Pagar fatura' }).click()
  const dialog = page.getByRole('dialog')
  const wallet = dialog.getByLabel('Pagar com a carteira')
  await expect(wallet.locator('option', { hasText: 'Vale-alimentação' })).toHaveCount(0)
  await expect(wallet).toHaveValue(ids.conta)
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Continuar' }).click()
  await expect(dialog.getByText(/Não conta como despesa de novo/)).toBeVisible()
  await expectNoA11yViolations(page)
  await dialog.getByRole('button', { name: 'Confirmar pagamento' }).click()
  await expect(dialog).toBeHidden()

  expect(lastCall(state, 'pay_card_invoice')).toMatchObject({ p_invoice_id: ids.invDec, p_amount_cents: 30000, p_wallet_id: ids.conta, p_paid_on: TODAY })
  await expect(page.getByText('Paga', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Pagar fatura' })).toHaveCount(0)

  // Histórico de dezembro: Farmácia como despesa "Cartão" (vencimento 05/12) e o pagamento como neutro
  await page.goto('/historico')
  await expect(page.getByText(/Nubank · À vista · Casa/)).toBeVisible()
  await expect(page.getByText(/Pagamento de fatura · Conta corrente/)).toBeVisible()
  // despesas = 120,00 (padaria) + 300,00 (parcela); os 300,00 do pagamento não contam de novo
  await expect(page.locator('p', { hasText: /^Despesas$/ }).locator('xpath=following-sibling::p[1]')).toHaveText(/420,00/)
  await expectNoA11yViolations(page)
})

test('painel: fatura aberta e próximo vencimento vindos do banco; despesas incluem o cartão', async ({ page }) => {
  await setup(page, { withCard: true })
  await page.goto('/')
  const cards = page.getByRole('region', { name: 'Cartões' })
  await expect(cards.getByText('Nubank')).toBeVisible()
  await expect(cards.getByText(/Próximo vencimento 05\/12\/2026 · R\$\s300,00 · Vencida/)).toBeVisible()
  await expect(cards.getByText(/janeiro de 2027/)).toBeVisible()
  await expect(page.getByText(/R\$\s300,00 no cartão/)).toBeVisible()
  await expectNoA11yViolations(page)
})

test('cartões aparecem na navegação', async ({ page, isMobile }) => {
  await setup(page)
  await page.goto('/')
  if (isMobile) {
    await page.getByRole('button', { name: 'Menu da conta' }).click()
    await page.getByRole('link', { name: 'Cartões', exact: true }).click()
  } else {
    await page.getByRole('navigation').getByRole('link', { name: 'Cartões' }).first().click()
  }
  await expect(page).toHaveURL(/\/cartoes$/)
})

test('erro do servidor aparece em português (nome de cartão repetido)', async ({ page }) => {
  await setup(page, { withCard: true })
  await page.goto('/cartoes')
  await page.getByRole('button', { name: 'Novo', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Nome').fill('nubank')
  await dialog.getByRole('button', { name: 'Cadastrar' }).click()
  await expect(dialog.getByText('Você já tem um cartão com esse nome.')).toBeVisible()
  await expectNoA11yViolations(page)
})

test('abrir uma compra da fatura para editar', async ({ page }) => {
  await setup(page, { withCard: true })
  await page.goto(`/cartoes/${ids.card}/faturas/2027-01`)
  await page.getByRole('button', { name: /Geladeira/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Compra no cartão' })
  await expect(dialog.getByLabel('Descrição')).toHaveValue('Geladeira')
  await expect(dialog.getByRole('list').getByRole('listitem')).toHaveCount(10) // prévia: 10 parcelas, jan a out de 2027
  await expect(dialog.getByRole('button', { name: 'Excluir compra' })).toBeVisible()
  await expectNoA11yViolations(page)
})
