/** Aparência do app. Preferência por aparelho (localStorage); não vai para o banco. */
export type Theme = 'dark' | 'light' | 'pink'

export const THEMES: readonly Theme[] = ['dark', 'light', 'pink']
export const THEME_KEY = 'ao-finance:theme'
export const DEFAULT_THEME: Theme = 'dark'

/** Cor da barra do navegador/sistema em cada tema (igual ao fundo `abyss`). */
export const THEME_COLOR: Record<Theme, string> = { dark: '#0a1424', light: '#f3f6fb', pink: '#fdeef4' }

export const isTheme = (v: unknown): v is Theme => typeof v === 'string' && (THEMES as readonly string[]).includes(v)

export function readTheme(): Theme {
  try {
    const v = localStorage.getItem(THEME_KEY)
    return isTheme(v) ? v : DEFAULT_THEME
  } catch {
    return DEFAULT_THEME
  }
}

export function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // modo privado ou armazenamento cheio: o tema vale só até fechar a página
  }
}

export function applyTheme(theme: Theme): void {
  try {
    const root = document.documentElement
    root.dataset.theme = theme
    root.style.colorScheme = theme === 'dark' ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
    document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', theme === 'dark' ? 'dark' : 'light')
  } catch {
    // sem DOM (não acontece no navegador); o tema escuro do CSS continua valendo
  }
}
