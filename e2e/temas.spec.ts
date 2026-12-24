import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { installFakeSupabase, seed, TODAY } from './fake-supabase'

/**
 * Conferência dos três temas: cada tela principal passa no axe (WCAG 2.1 A/AA, inclusive contraste)
 * em escuro, branco e rosa, no desktop e no celular. Com SHOTS=<pasta>, também salva capturas.
 */
const themes = ['dark', 'light', 'pink'] as const
const shots = process.env.SHOTS

async function check(page: Page, name: string) {
  await page.waitForLoadState('networkidle')
  // a folha entra com 220 ms de animação de opacidade: medir no meio dela daria contraste falso
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running'))
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => `${name}: ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: true })
}

for (const theme of themes) {
  test(`tema ${theme}: telas principais sem violações do axe`, async ({ page }, info) => {
    await page.clock.setFixedTime(new Date(`${TODAY}T12:00:00-03:00`))
    await page.addInitScript((t) => localStorage.setItem('ao-finance:theme', t), theme)
    await installFakeSupabase(page, seed({ withCard: true, visual: true }))
    const tag = `${theme}-${info.project.name}`
    if (info.project.name === 'celular') await page.setViewportSize({ width: 390, height: 844 })

    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await expect(page.getByText('Conta corrente').first()).toBeVisible()
    await check(page, `${tag}-painel`)

    await page.goto('/historico')
    await expect(page.getByText(/dividido com a Bia/)).toBeVisible()
    await check(page, `${tag}-historico`)

    await page.goto('/carteiras')
    await expect(page.getByText('Dinheiro').first()).toBeVisible()
    await check(page, `${tag}-carteiras`)

    await page.getByRole('button', { name: 'Novo lançamento' }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await check(page, `${tag}-lancar`)
    await page.keyboard.press('Escape')

    await page.goto('/investimentos')
    await expect(page.getByText('Tesouro Selic 2029')).toBeVisible()
    await check(page, `${tag}-investimentos`)

    await page.goto('/conta')
    await expect(page.getByRole('group', { name: 'Aparência' })).toBeVisible()
    await check(page, `${tag}-conta`)

    await page.goto('/conta/categorias')
    await expect(page.getByText('Mercado')).toBeVisible()
    await check(page, `${tag}-categorias`)
    await page.getByRole('button', { name: 'Nova' }).click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await check(page, `${tag}-nova-categoria`)
  })
}

test('trocar o tema na Conta vale na hora e depois de recarregar', async ({ page }) => {
  await installFakeSupabase(page, seed())
  await page.goto('/conta')
  await page.getByText('Rosa', { exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'pink')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#fdeef4')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'pink')
  await expect(page.getByRole('radio', { name: 'Rosa' })).toBeChecked()
})

test('Aparência funciona só com teclado, com foco visível', async ({ page, isMobile }) => {
  test.skip(isMobile, 'teclado físico: só no desktop')
  await installFakeSupabase(page, seed())
  await page.goto('/conta')
  await page.getByRole('radio', { name: 'Escuro' }).focus()
  const label = page.locator('label', { has: page.getByRole('radio', { name: 'Escuro' }) })
  await expect(label).toHaveCSS('outline-style', 'solid') // foco visível no cartão da opção
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('radio', { name: 'Branco' })).toBeChecked()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'pink')
})
