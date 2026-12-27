import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router'
import { LoadError } from '@/components/ui/LoadError'
import { Notice } from '@/components/ui/Notice'
import { Segmented } from '@/components/ui/Segmented'
import { Switch } from '@/components/ui/Switch'
import { friendlyError } from '@/lib/errors'
import type { DaysAhead, NotificationPreferences } from '@/types/domain'
import { useNotificationPreferences, useSaveNotificationPreferences } from './hooks'

const kinds = [
  { key: 'invoiceClosing', title: 'Fatura fechando', text: 'Um dia antes de fechar' },
  { key: 'invoiceDue', title: 'Fatura vencendo', text: 'Antes do vencimento e no dia' },
  { key: 'invoiceOverdue', title: 'Fatura vencida', text: '1 e 7 dias depois, se faltar pagar' },
] as const

const ahead = [
  { value: '1', label: '1 dia antes' },
  { value: '3', label: '3 dias antes' },
  { value: '5', label: '5 dias antes' },
] as const

export function NotificationSettingsPage() {
  const preferences = useNotificationPreferences()
  const save = useSaveNotificationPreferences()
  const current = preferences.data
  const change = (part: Partial<NotificationPreferences>) => save.mutate({ ...current!, ...part })

  return (
    <div className="max-w-lg">
      <Link to="/conta" className="-my-3 inline-flex min-h-11 items-center gap-1.5 text-sm text-fog hover:text-foam">
        <ArrowLeft className="size-4" aria-hidden />
        Conta
      </Link>
      <h1 className="mt-3 text-3xl font-semibold">Notificações</h1>
      <p className="mt-1 text-fog">
        Escolha o que aparece em <Link to="/avisos" className="font-medium text-accent hover:underline">Avisos</Link>. Só você vê suas escolhas, e elas valem em todos os seus aparelhos.
      </p>

      <LoadError queries={[preferences]} className="mt-6" />
      {save.isError && <div className="mt-6"><Notice tone="error">{friendlyError(save.error)}</Notice></div>}
      {preferences.isPending && <p className="mt-8 text-fog">Carregando…</p>}

      {current && (
        <section className="mt-8" aria-labelledby="o-que-avisar">
          <h2 id="o-que-avisar" className="text-lg font-semibold">O que avisar</h2>
          <ul className="mt-3 divide-y divide-reef/70 overflow-hidden rounded-row border border-reef bg-harbor">
            {kinds.map(({ key, title, text }) => (
              <li key={key} className="px-4 py-3.5">
                <div className="flex items-center gap-4">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium leading-snug">{title}</span>
                    <span className="mt-0.5 block text-sm text-fog">{text}</span>
                  </span>
                  <Switch checked={current[key]} label={title} onChange={(on) => change({ [key]: on })} />
                </div>
                {key === 'invoiceDue' && current.invoiceDue && (
                  <Segmented
                    label="Antecedência"
                    name="invoice-due-days"
                    className="mt-3 grid-cols-3"
                    options={ahead}
                    value={String(current.invoiceDueDays) as '1' | '3' | '5'}
                    onChange={(days) => change({ invoiceDueDays: Number(days) as DaysAhead })}
                  />
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
