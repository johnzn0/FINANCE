import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { todayISO } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { parseForm, totalValuationSchema, unitValuationSchema } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Investment } from '@/types/domain'
import { useRecordValuation } from './hooks'

function Form({ investment: inv, onClose }: { investment: Investment; onClose: () => void }) {
  const record = useRecordValuation()
  const toast = useToast()
  const { errors, setErrors, clear } = useFieldErrors()
  const [total, setTotal] = useState(inv.position.marketValueCents ?? 0)
  const byQuantity = inv.valuationMode === 'unit_price'

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    record.reset()
    const onSuccess = () => { toast('Valor atualizado.'); onClose() }
    if (byQuantity) {
      const parsed = parseForm(unitValuationSchema, e.currentTarget)
      if (!parsed.ok) return setErrors(parsed.errors)
      setErrors({})
      record.mutate({ investmentId: inv.id, asOf: parsed.data.as_of, unitPriceCents: parsed.data.price, totalValueCents: null }, { onSuccess })
    } else {
      const parsed = parseForm(totalValuationSchema, e.currentTarget)
      if (!parsed.ok) return setErrors(parsed.errors)
      setErrors({})
      record.mutate({ investmentId: inv.id, asOf: parsed.data.as_of, unitPriceCents: null, totalValueCents: parsed.data.total_cents }, { onSuccess })
    }
  }

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <p className="text-sm text-fog">
        {byQuantity
          ? 'Informe o preço atual de uma unidade. O valor de mercado será a quantidade que você tem vezes esse preço.'
          : 'Informe quanto o investimento vale hoje (como aparece na corretora ou no banco).'}{' '}
        O app não busca preços sozinho: este valor é o que você informou.
      </p>
      <TextField label="Data da avaliação" name="as_of" type="date" defaultValue={todayISO()} max={todayISO()} min="2000-01-01" error={errors.as_of} />
      {byQuantity ? (
        <TextField label="Preço atual por unidade (R$)" name="price" inputMode="decimal" autoComplete="off" autoFocus placeholder="Ex.: 38,45" error={errors.price} />
      ) : (
        <MoneyField label="Valor atual total" name="total_cents" value={total} onChange={(c) => { setTotal(c); clear('total_cents') }} error={errors.total_cents} autoFocus />
      )}
      {record.isError && <Notice tone="error">{friendlyError(record.error)}</Notice>}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={record.isPending}>Salvar valor</Button>
      </div>
    </form>
  )
}

export function ValuationSheet({ investment, open, onClose }: { investment: Investment; open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Atualizar valor">
      <Form investment={investment} onClose={onClose} />
    </Sheet>
  )
}
