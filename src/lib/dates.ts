/** Datas de lançamento são "AAAA-MM-DD" sem fuso; aqui só se faz aritmética de calendário. */
const pad = (n: number) => String(n).padStart(2, '0')
const utc = (iso: string) => {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
const toISO = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`

/** Hoje no fuso do aparelho (o que a pessoa enxerga no calendário dela). */
export function todayISO(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export const currentMonth = (now = new Date()) => todayISO(now).slice(0, 7)

export function addMonths(month: string, delta: number): string {
  const [y = 0, m = 1] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}

/** Intervalo [from, to) do mês: `to` é o primeiro dia do mês seguinte. */
export function monthBounds(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: `${addMonths(month, 1)}-01` }
}

export function addDays(iso: string, delta: number): string {
  const d = utc(iso)
  d.setUTCDate(d.getUTCDate() + delta)
  return toISO(d)
}

/** Dias de `from` até `to` (negativo se `to` for antes). */
export const daysBetween = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000)

const monthFmt = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
export const monthLabel = (month: string) => monthFmt.format(utc(`${month}-01`))
export const monthName = (month: string) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(utc(`${month}-01`))

export function dayLabel(iso: string, today = todayISO()): string {
  if (iso === today) return 'Hoje'
  if (iso === addDays(today, -1)) return 'Ontem'
  const sameYear = iso.slice(0, 4) === today.slice(0, 4)
  return new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(sameYear ? {} : { year: 'numeric' }),
    timeZone: 'UTC',
  }).format(utc(iso))
}

/** "2026-12-05" → "05/12/2026". */
export const formatDateBR = (iso: string) => iso.split('-').reverse().join('/')

/** "05/12" no ano de hoje; com o ano nos demais. */
export const formatDateShort = (iso: string, today = todayISO()) =>
  iso.slice(0, 4) === today.slice(0, 4) ? formatDateBR(iso).slice(0, 5) : formatDateBR(iso)
