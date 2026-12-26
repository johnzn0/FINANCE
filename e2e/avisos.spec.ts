import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { ids, installFakeSupabase, seed, TODAY } from './fake-supabase'

/**
 * Central de avisos (Avisos) e preferências (Conta → Notificações). As regras de quando cada aviso surge
 * e quem pode vê-lo são testadas no banco (supabase/tests/notifications.test.ts).
 */
const shots = process.env.SHOTS
const bell = (page: Page) => page.getByRole('link', { name: /^Avisos/ }).filter({ visible: true }).first()
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)

async function axe(page: Page, name: string) {
  await page.waitForLoadState('networkidle')
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${name}: ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true })
}

/** Fatura do Nubank vencida há 9 dias (hoje = 14/12), um aviso já lido e um cartão com fechamento amanhã. */
function state() {
  const s = seed({ withCard: true })
  s.notifications.push({ id: '00000000-0000-4000-8000-00000000f001', kind: 'invoice_due_today', invoice_id: ids.invDec, reference_on: '2026-12-05', notice_on: '2026-12-05', read_at: '2026-12-05T13:00:00Z' })
  s.cards.push({ id: '00000000-0000-4000-8000-0000000000d2', family_id: ids.family, name: 'Inter', label: null, closing_day: 15, due_day: 22, limit_cents: null, visibility: 'private', owner_id: ids.user, default_wallet_id: ids.conta, archived_at: null })
  s.card_invoices.push({ id: '00000000-0000-4000-8000-0000000000e9', card_id: '00000000-0000-4000-8000-0000000000d2', reference_month: '2026-12-01', closing_on: '2026-12-15', due_on: '2026-12-22' })
  s.card_purchases.push({ id: '00000000-0000-4000-8000-0000000000e8', card_id: '00000000-0000-4000-8000-0000000000d2', kind: 'purchase', description: 'Tênis', category_id: ids.catCasa, purchased_on: '2026-12-02', total_cents: 17888, installments_count: 1, note: null, canceled_at: null, first_invoice_month: '2026-12-01' })
  s.card_installments.push({ id: '00000000-0000-4000-8000-0000000000e7', purchase_id: '00000000-0000-4000-8000-0000000000e8', card_id: '00000000-0000-4000-8000-0000000000d2', invoice_id: '00000000-0000-4000-8000-0000000000e9', number: 1, amount_cents: 17888 })
  return s
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00-03:00`))
})

test('sino → avisos → lido → fatura', async ({ page }) => {
  const s = state()
  await installFakeSupabase(page, s)
  await page.goto('/')
  await expect(bell(page)).toHaveAccessibleName('Avisos, 2 não lidos')
  await bell(page).click()

  await expect(page.getByRole('heading', { name: 'Avisos', level: 1 })).toBeVisible()
  const today = page.getByRole('region', { name: 'Hoje' })
  await expect(today.getByRole('link')).toHaveText([/Novo.*Fatura do Nubank está vencida há 9 dias.*venceu em 05\/12/, /Novo.*Fatura do Inter fecha amanhã.*fecha em 15\/12/])
  const older = page.getByRole('region', { name: 'sábado, 5 de dezembro' })
  await expect(older.getByRole('link')).toHaveText([/^Fatura do Nubank vence hoje/])

  // abrir já marca como lido no banco e zera o sino; o destaque dos novos continua nesta visita
  await expect(bell(page)).toHaveAccessibleName('Avisos')
  expect(s.notifications.every((n) => n.read_at)).toBe(true)
  await expect(today.getByText('Novo')).toHaveCount(2)

  await today.getByRole('link', { name: /Nubank/ }).click()
  await expect(page).toHaveURL(`/cartoes/${ids.card}/faturas/2026-12`)

  // voltando: sem destaque
  await bell(page).click()
  await expect(page.getByRole('region', { name: 'Hoje' }).getByRole('link')).toHaveCount(2)
  await expect(page.getByText('Novo', { exact: true })).toHaveCount(0)
})

test('pagar a fatura tira o aviso da contagem e ele passa a dizer "Paga"', async ({ page }) => {
  await installFakeSupabase(page, seed({ withCard: true }))
  await page.goto(`/cartoes/${ids.card}/faturas/2026-12`)
  await expect(bell(page)).toHaveAccessibleName('Avisos, 1 não lido')
  await page.getByRole('button', { name: 'Pagar fatura' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Continuar' }).click()
  await dialog.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(bell(page)).toHaveAccessibleName('Avisos')
  await bell(page).click()
  await expect(page.getByRole('link', { name: /Fatura do Nubank está vencida há 9 dias.*Paga/ })).toBeVisible()
})

test('preferências: chaves e antecedência salvam na hora e continuam ao recarregar', async ({ page }) => {
  const s = seed({ withCard: true })
  await installFakeSupabase(page, s)
  await page.goto('/conta')
  await page.getByRole('link', { name: /Notificações/ }).click()
  await expect(page.getByRole('heading', { name: 'Notificações', level: 1 })).toBeVisible()

  await page.getByText('5 dias antes').click()
  // toques seguidos, sem esperar a resposta: nenhum se perde
  await page.getByRole('switch', { name: 'Fatura fechando' }).click()
  await page.getByRole('switch', { name: 'Fatura vencida' }).click()
  await expect.poll(() => s.notification_preferences).toMatchObject({ invoice_closing: false, invoice_due: true, invoice_due_days: 5, invoice_overdue: false })

  await page.reload()
  await expect(page.getByRole('switch', { name: 'Fatura fechando' })).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByRole('radio', { name: '5 dias antes' })).toBeChecked()
  // teclado: a chave liga com espaço
  await page.getByRole('switch', { name: 'Fatura fechando' }).focus()
  await page.keyboard.press('Space')
  await expect.poll(() => s.notification_preferences.invoice_closing).toBe(true)
})

test('sem avisos e com falha do servidor', async ({ page }) => {
  await installFakeSupabase(page, seed())
  await page.goto('/avisos')
  await expect(page.getByText(/Nenhum aviso por enquanto/)).toBeVisible()
  await expect(bell(page)).toHaveAccessibleName('Avisos')

  await page.route('**/rest/v1/rpc/refresh_notifications', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }))
  await page.reload()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByText(/Nenhum aviso/)).toHaveCount(0)
  // o resto do app segue funcionando
  await page.goto('/')
  await expect(page.getByText('Conta corrente').first()).toBeVisible()
})

for (const theme of ['dark', 'light', 'pink'] as const) {
  test(`tema ${theme}: avisos e preferências sem violações do axe`, async ({ page }, info) => {
    await page.addInitScript((t) => localStorage.setItem('ao-finance:theme', t), theme)
    await installFakeSupabase(page, state())
    const tag = `${theme}-${info.project.name}`
    await page.goto('/')
    await expect(bell(page)).toHaveAccessibleName('Avisos, 2 não lidos')
    await axe(page, `${tag}-sino`)
    await page.goto('/avisos')
    await expect(page.getByText('Fatura do Inter fecha amanhã')).toBeVisible()
    await axe(page, `${tag}-avisos`)
    await page.goto('/conta/notificacoes')
    await expect(page.getByRole('switch').first()).toBeVisible()
    await axe(page, `${tag}-notificacoes`)
  })
}

for (const width of [320, 360, 390]) {
  test(`${width}px: nada cortado nem rolagem lateral`, async ({ page, isMobile }) => {
    test.skip(!isMobile, 'larguras de celular')
    await page.setViewportSize({ width, height: 760 })
    const s = state()
    s.profiles[0]!.display_name = 'Maximiliano Albuquerque'
    s.cards[0]!.name = 'Cartão com um nome bem comprido para testar'
    await installFakeSupabase(page, s)
    for (const path of ['/', '/historico', '/avisos', '/conta/notificacoes', '/conta']) {
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await page.waitForLoadState('networkidle')
      expect(await noOverflow(page), path).toBe(true)
      // o título da linha do avatar não passa por baixo do sino
      const box = (await bell(page).boundingBox())!
      const overlaps = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('a')?.getAttribute('href'), { x: box.x + 4, y: box.y + box.height / 2 })
      expect(overlaps, path).toBe('/avisos')
      expect(box.width).toBeGreaterThanOrEqual(44)
    }
  })
}
