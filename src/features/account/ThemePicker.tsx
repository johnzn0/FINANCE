import { useState } from 'react'
import { cn } from '@/lib/cn'
import { applyTheme, readTheme, saveTheme } from '@/lib/theme'
import type { Theme } from '@/lib/theme'

/**
 * Cores reais de cada tema, só para as miniaturas: a miniatura precisa mostrar o tema que ainda NÃO está
 * aplicado, então não dá para usar os tokens (que valem para o tema atual). Mesmos valores de index.css.
 */
const preview: Record<Theme, { label: string; bg: string; card: string; line: string; accent: string; up: string; down: string }> = {
  dark: { label: 'Escuro', bg: '#0a1424', card: '#0f1d33', line: '#23395c', accent: '#3fdb9a', up: '#3fdb9a', down: '#f58a7a' },
  light: { label: 'Branco', bg: '#f3f6fb', card: '#ffffff', line: '#cbd5e3', accent: '#0a7a50', up: '#0a7a50', down: '#bf3326' },
  pink: { label: 'Rosa', bg: '#fdeef4', card: '#fff8fb', line: '#efc3d4', accent: '#b8226f', up: '#087046', down: '#b72d20' },
}

function Miniature({ theme }: { theme: Theme }) {
  const p = preview[theme]
  return (
    <span aria-hidden className="block h-16 w-full overflow-hidden rounded-field border" style={{ background: p.bg, borderColor: p.line }}>
      <span className="m-2 block rounded-md border p-1.5" style={{ background: p.card, borderColor: p.line }}>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-8 rounded-full" style={{ background: p.up }} />
          <span className="h-1.5 w-5 rounded-full" style={{ background: p.down }} />
        </span>
        <span className="mt-1.5 block h-2.5 w-10 rounded-full" style={{ background: p.accent }} />
      </span>
    </span>
  )
}

/** Escolha de aparência. Vale só neste aparelho (localStorage); não vai para o banco. */
export function ThemePicker() {
  const [theme, setTheme] = useState<Theme>(() => readTheme())

  function choose(next: Theme) {
    setTheme(next)
    saveTheme(next)
    applyTheme(next)
  }

  return (
    <fieldset>
      <legend className="font-display text-lg font-semibold">Aparência</legend>
      <p className="mt-1 text-sm text-fog">Vale só neste aparelho.</p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        {(Object.keys(preview) as Theme[]).map((t) => (
          <label
            key={t}
            className={cn(
              'cursor-pointer rounded-row border p-2 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent',
              theme === t ? 'border-accent bg-tide' : 'border-reef hover:bg-tide/60',
            )}
          >
            <input type="radio" name="theme" value={t} checked={theme === t} onChange={() => choose(t)} className="sr-only" />
            <Miniature theme={t} />
            <span className="mt-2 block text-center text-sm font-medium">{preview[t].label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
