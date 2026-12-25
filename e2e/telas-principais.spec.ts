import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ids, installFakeSupabase, seed, TODAY } from './fake-supabase'
import type { FakeState } from './fake-supabase'

/** Início, Novo lançamento e Histórico: o que precisa caber na tela, o que não pode se perder e as falhas de rede. */
async function setup(page: Page, path = '/', theme = 'dark') {
  const state = seed({ withCard: true })
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00-03:00`))
  await page.addInitScript((t) => localStorage.setItem('ao-finance:theme', t), theme)
  await installFakeSupabase(page, state)
  await page.goto(path)
  return state
}

async function axe(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
}

const lastCall = (s: FakeState, name: string) => [...s.rpcCalls].reverse().find((c) => c.name === name)?.args
const openSheet = async (page: Page) => {
  await page.getByRole('button', { name: 'Novo lançamento' }).filter({ visible: true }).click()
  return page.getByRole('dialog', { name: 'Novo lançamento' })
}

test('celular: Início mostra saldo, mês e faturas a pagar sem rolar', async ({ page, isMobile }) => {
  test.skip(!isMobile)
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page)
  await expect(page.getByRole('heading', { name: 'Saldo total' })).toBeInViewport()
  const bar = (await page.getByRole('navigation', { name: 'Principal' }).last().boundingBox())!
  const bill = (await page.getByRole('region', { name: 'Faturas a pagar' }).getByRole('listitem').first().boundingBox())!
  expect(bill.y + bill.height).toBeLessThan(bar.y)
})

test('celular: a lista do Histórico começa na metade de cima da tela', async ({ page, isMobile }) => {
  test.skip(!isMobile)
  await page.setViewportSize({ width: 390, height: 844 })
  await setup(page, '/historico')
  const first = page.getByRole('main').getByRole('list').first()
  await expect(first).toBeVisible()
  expect((await first.boundingBox())!.y).toBeLessThan(360)
})

test('lançar: foco no valor e botão à vista mesmo com pouca altura (teclado aberto)', async ({ page, isMobile }) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1280, height: 508 })
  const state = await setup(page)
  const sheet = await openSheet(page)
  await expect(sheet.getByLabel('Valor')).toBeFocused()
  await expect(sheet.getByRole('button', { name: 'Registrar despesa' })).toBeInViewport({ ratio: 1 })
  await page.keyboard.type('4590')
  await sheet.getByLabel('Descrição').fill('Padaria nova')
  await sheet.getByRole('group', { name: 'Mais usadas' }).getByRole('button', { name: 'Mercado' }).click()
  await expect(sheet.getByRole('button', { name: 'Registrar despesa' })).toBeInViewport({ ratio: 1 })
  await axe(page)
  await sheet.getByRole('button', { name: 'Registrar despesa' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(lastCall(state, 'create_transaction')).toMatchObject({ p_wallet_id: ids.conta, p_kind: 'expense', p_amount_cents: 4590, p_category_id: ids.catMercado, p_occurred_on: TODAY })
})

test('lançar sem preencher: o erro recebe o foco e fica visível', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 508 })
  await setup(page)
  const sheet = await openSheet(page)
  await sheet.getByLabel('Valor').fill('10,00')
  await sheet.getByRole('button', { name: 'Registrar despesa' }).click()
  await expect(sheet.getByLabel('Descrição')).toBeFocused()
  await expect(sheet.getByText('Descreva o lançamento.')).toBeInViewport()
  await axe(page)
})

test('fechar com algo digitado pergunta antes; sem nada digitado fecha direto', async ({ page }) => {
  await setup(page)
  const sheet = await openSheet(page)
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()

  await openSheet(page)
  await page.keyboard.type('4590')
  await page.mouse.click(5, 5) // fora da janela
  const question = page.getByRole('alertdialog', { name: 'Descartar o que você digitou?' })
  await expect(question).toBeVisible()
  await axe(page)
  await question.getByRole('button', { name: 'Continuar editando' }).click()
  await expect(question).toBeHidden()
  await expect(sheet.getByLabel('Valor')).toHaveValue(/45,90/)
  await expect(sheet.getByLabel('Valor')).toBeFocused()

  // Esc pergunta; Esc de novo volta ao formulário em vez de perder tudo
  await page.keyboard.press('Escape')
  await expect(question).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(question).toBeHidden()
  await expect(sheet.getByLabel('Valor')).toHaveValue(/45,90/)

  await sheet.getByRole('button', { name: 'Fechar' }).click()
  await question.getByRole('button', { name: 'Descartar' }).click()
  await expect(sheet).toBeHidden()
  await openSheet(page)
  await expect(sheet.getByLabel('Valor')).toHaveValue(/0,00/)
})

test('compra no cartão pelo "+": mostra a fatura, grava no cartão e não mexe na conta', async ({ page }) => {
  const state = await setup(page)
  const before = state.transactions.length
  const sheet = await openSheet(page)
  await page.keyboard.type('30000')
  await sheet.getByLabel('Descrição').fill('Tênis')
  await sheet.locator('label', { hasText: 'Nubank' }).click()
  await expect(sheet.getByText(/Entra na fatura de janeiro de 2027, que vence em 05\/01\/2027/)).toBeVisible()
  await sheet.getByLabel('Parcelas').fill('3')
  await expect(sheet.getByText(/3 parcelas, de janeiro de 2027 a março de 2027/)).toBeVisible()
  await axe(page)
  await sheet.getByRole('button', { name: 'Registrar compra' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText(/Compra de R\$\s300,00 em 3× registrada/)).toBeVisible()
  expect(lastCall(state, 'create_card_purchase')).toMatchObject({ p_card_id: ids.card, p_total_cents: 30000, p_installments_count: 3, p_kind: 'purchase', p_purchased_on: TODAY })
  expect(state.transactions).toHaveLength(before)
})

test('tipo de lançamento troca com as setas do teclado', async ({ page }) => {
  await setup(page)
  const sheet = await openSheet(page)
  await sheet.getByRole('radio', { name: 'Despesa' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(sheet.getByRole('radio', { name: 'Receita' })).toBeChecked()
  await expect(sheet.getByRole('button', { name: 'Registrar receita' })).toBeVisible()
})

for (const path of ['/', '/historico']) {
  test(`sem conexão em ${path}: um aviso só, nada de R$ 0,00, e "Tentar de novo" recupera`, async ({ page }) => {
    let offline = true
    await setup(page, '/conta')
    await page.route('**/rest/v1/**', (route) => {
      const membership = route.request().url().includes('family_members') || route.request().url().includes('profiles')
      return offline && !membership ? route.abort() : route.fallback()
    })
    await page.goto(path)
    const retry = page.getByRole('button', { name: 'Tentar de novo' })
    await expect(retry).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('alert')).toHaveCount(1)
    await expect(page.getByRole('main')).not.toContainText('0,00')
    await axe(page)
    offline = false
    await retry.click()
    await expect(retry).toBeHidden()
    await expect(page.getByRole('main')).toContainText('420,00')
  })
}

for (const theme of ['light', 'pink']) {
  test(`tema ${theme}: lançar, excluir e telas principais sem violações do axe`, async ({ page }) => {
    await setup(page, '/', theme)
    await axe(page)
    const sheet = await openSheet(page)
    await sheet.locator('label', { hasText: 'Nubank' }).click()
    await axe(page)
    await page.keyboard.press('Escape')
    await page.goto('/historico')
    await page.getByRole('button', { name: /Padaria/ }).click()
    await page.getByRole('button', { name: 'Excluir lançamento' }).click()
    await axe(page)
  })
}

test('320 px: valores em uma linha, nada passa da largura e voltar tem área de toque', async ({ page, isMobile }) => {
  test.skip(!isMobile)
  await page.setViewportSize({ width: 320, height: 640 })
  const state = seed({ withCard: true })
  state.transactions.push({ ...state.transactions[0]!, id: '00000000-0000-4000-8000-0000000000f9', kind: 'income', amount_cents: 1234567, description: 'Salário', category_id: null })
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00-03:00`))
  await installFakeSupabase(page, state)
  for (const path of ['/', '/historico', `/cartoes/${ids.card}`]) {
    await page.goto(path)
    await expect(page.getByRole('main').getByText(/^R\$\s/).first()).toBeVisible()
    const broken = await page.evaluate(() =>
      [...document.querySelectorAll('main p, main dd, main span')].filter((e) => {
        if (e.children.length || !/^[−-]?R\$\s[\d.,]+$/.test(e.textContent!.trim())) return false
        const r = document.createRange()
        r.selectNodeContents(e)
        return new Set([...r.getClientRects()].map((q) => Math.round(q.top))).size > 1
      }).map((e) => e.textContent))
    expect(broken, path).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
  }
  const back = page.getByRole('main').getByRole('link', { name: 'Cartões' })
  expect((await back.boundingBox())!.height).toBeGreaterThanOrEqual(44)
})
