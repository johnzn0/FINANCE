import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { installFakeSupabase, seed } from './fake-supabase'

/**
 * Barra inferior configurável: para cada combinação ordenada das duas vagas e cada largura,
 * o rótulo cabe inteiro, não há rolagem horizontal, o teclado alcança cada aba com foco visível
 * e o axe não acha violações.
 */
const dest = { '/carteiras': 'Carteiras', '/investimentos': 'Investimentos', '/cartoes': 'Cartões' } as const
/** Na barra, o nome curto; no menu, o completo. */
const inBar = { ...dest, '/investimentos': 'Investir' } as const
const keys = Object.keys(dest) as (keyof typeof dest)[]
const pairs = keys.flatMap((a) => keys.filter((b) => b !== a).map((b) => [a, b] as const))

test.skip(({ isMobile }) => !isMobile, 'barra inferior só existe no celular')

for (const width of [320, 360, 390]) {
  for (const [a, b] of pairs) {
    test(`${width}px: ${dest[a]} + ${dest[b]}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 760 })
      await page.addInitScript((v) => localStorage.setItem('ao-finance:nav-slots', v), JSON.stringify([a, b]))
      await installFakeSupabase(page, seed({ withCard: true }))
      await page.goto('/')
      const bar = page.getByRole('navigation', { name: 'Principal' }).last()
      await expect(bar.getByRole('link')).toHaveText(['Início', 'Histórico', inBar[a], inBar[b]])

      // rótulo inteiro: nenhum link da barra corta o texto
      const clipped = await bar.getByRole('link').evaluateAll((els) =>
        els.filter((el) => el.scrollWidth > el.clientWidth + 0.5).map((el) => el.textContent))
      expect(clipped).toEqual([])
      // sem rolagem horizontal na página
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      // teclado: cada aba recebe foco com contorno visível
      for (const name of ['Início', 'Histórico', inBar[a], inBar[b]]) {
        const link = bar.getByRole('link', { name, exact: true })
        await link.focus()
        await page.keyboard.press('Shift+Tab')
        await page.keyboard.press('Tab')
        await expect(link).toBeFocused()
        await expect(link).toHaveCSS('outline-style', 'solid')
      }

      // o que não está na barra está no menu do avatar
      const outside = keys.find((k) => k !== a && k !== b)!
      await page.getByRole('button', { name: 'Menu da conta' }).click()
      await expect(page.getByRole('navigation', { name: 'Mais opções' }).getByRole('link')).toHaveText([dest[outside], 'Família', 'Conta'])

      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`)).toEqual([])
    })
  }
}

test('rota ativa fora da barra: ponto no avatar e a tela continua acessível pelo menu', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ao-finance:nav-slots', JSON.stringify(['/carteiras', '/cartoes'])))
  await installFakeSupabase(page, seed({ withCard: true }))
  await page.goto('/investimentos')
  const avatar = page.getByRole('button', { name: 'Menu da conta' })
  await expect(page.getByTestId('menu-here-dot')).toBeVisible()
  await avatar.click()
  await expect(page.getByRole('navigation', { name: 'Mais opções' }).getByRole('link', { name: 'Investimentos' })).toHaveAttribute('aria-current', 'page')
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => v.id)).toEqual([])
})

test('trocar na Conta atualiza a barra na hora, sem recarregar', async ({ page }) => {
  await installFakeSupabase(page, seed({ withCard: true }))
  await page.goto('/conta')
  const bar = page.getByRole('navigation', { name: 'Principal' }).last()
  await page.getByLabel('Segunda vaga').selectOption('/cartoes')
  await expect(bar.getByRole('link')).toHaveText(['Início', 'Histórico', 'Carteiras', 'Cartões'])
  await page.getByLabel('Primeira vaga').selectOption('/cartoes') // repete: troca as duas
  await expect(page.getByLabel('Segunda vaga')).toHaveValue('/carteiras')
  await expect(bar.getByRole('link')).toHaveText(['Início', 'Histórico', 'Cartões', 'Carteiras'])
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(violations.map((v) => v.id)).toEqual([])
})
