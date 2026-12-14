import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useWallets } from '@/features/wallets/hooks'
import { divToCents, mulToCents, parseDecimal } from '@/lib/decimal'
import { todayISO } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { formatCents } from '@/lib/money'
import { readLastInvestWallet, saveLastInvestWallet } from '@/lib/prefs'
import { movementSchema, parseForm } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Investment, MovementKind } from '@/types/domain'
import { useRecordMovement } from './hooks'
import { isCapitalIn, isIncomeKind, isPositionKind, movementKindsFor, movementLabel } from './labels'

function walletHint(kind: MovementKind): string {
  if (isCapitalIn(kind)) return 'Sai da carteira como aporte em investimento (não conta como despesa).'
  if (isIncomeKind(kind)) return 'Entra na carteira como receita, na categoria "Rendimentos de investimentos".'
  return 'Entra na carteira como devolução do investimento (não conta como receita).'
}

function Form({ investment: inv, initialKind, onClose }: { investment: Investment; initialKind?: MovementKind | undefined; onClose: () => void }) {
  const wallets = useWallets()
  const record = useRecordMovement()
  const toast = useToast()
  const requestId = useRef(newRequestId())
  const { errors, setErrors, clear } = useFieldErrors()

  const kinds = movementKindsFor(inv.category, inv.valuationMode)
  const [kind, setKind] = useState<MovementKind>(initialKind && kinds.includes(initialKind) ? initialKind : (kinds[0] ?? 'buy'))
  const [qtyText, setQtyText] = useState('')
  const [priceCents, setPriceCents] = useState(0)
  const [totalCents, setTotalCents] = useState(0)
  const [feesCents, setFeesCents] = useState(0)
  const [taxCents, setTaxCents] = useState(0)

  const byQuantity = inv.valuationMode === 'unit_price'
  const positionKind = isPositionKind(kind)
  const incomeKind = isIncomeKind(kind)

  const usable = useMemo(() => (wallets.data ?? []).filter((w) => w.canWrite && w.kind !== 'meal_voucher'), [wallets.data])
  // Só compras e aportes lembram a última carteira usada (rotina de aporte mensal).
  // Venda, resgate e proventos começam em "Não lançar": creditar uma conta sem pedir seria surpresa.
  const remembered = useMemo(() => {
    const last = readLastInvestWallet()
    return usable.some((w) => w.id === last) ? (last ?? '') : ''
  }, [usable])
  const [walletId, setWalletId] = useState<string | null>(null) // null = ainda não escolhido pela pessoa
  const wallet = walletId ?? (isCapitalIn(kind) ? remembered : '')

  const onQty = (text: string) => {
    setQtyText(text)
    const q = parseDecimal(text)
    if (q === null || q <= 0n) return
    if (priceCents > 0) setTotalCents(mulToCents(q, priceCents))
    else if (totalCents > 0) setPriceCents(divToCents(totalCents, q))
  }
  const onPrice = (c: number) => {
    setPriceCents(c)
    const q = parseDecimal(qtyText)
    if (q !== null && q > 0n) setTotalCents(mulToCents(q, c))
    clear('amount_cents')
  }
  const onTotal = (c: number) => {
    setTotalCents(c)
    const q = parseDecimal(qtyText)
    if (q !== null && q > 0n) setPriceCents(divToCents(c, q))
    clear('amount_cents')
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    record.reset()
    const parsed = parseForm(movementSchema({ needsQuantity: byQuantity }), e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    const d = parsed.data
    record.mutate(
      {
        investmentId: inv.id, kind: d.kind, occurredOn: d.occurred_on, amountCents: d.amount_cents,
        quantity: isPositionKind(d.kind) && byQuantity ? d.quantity : null,
        feesCents: isPositionKind(d.kind) ? d.fees_cents : 0, taxWithheldCents: isIncomeKind(d.kind) ? d.tax_cents : 0,
        walletId: d.wallet_id, note: d.note, requestId: requestId.current,
      },
      {
        onSuccess: () => {
          saveLastInvestWallet(d.wallet_id)
          toast(`${movementLabel[d.kind]} de ${formatCents(d.amount_cents)} registrado.`)
          onClose()
        },
      },
    )
  }

  const amountLabel = positionKind ? (byQuantity ? 'Valor total' : 'Valor') : incomeKind ? 'Valor líquido recebido' : 'Valor devolvido'

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <SelectField label="Tipo de movimento" name="kind" value={kind} onChange={(e) => { setKind(e.target.value as MovementKind); setErrors({}) }}>
        {kinds.map((k) => <option key={k} value={k}>{movementLabel[k]}</option>)}
      </SelectField>
      <TextField label="Data" name="occurred_on" type="date" defaultValue={todayISO()} min="2000-01-01" error={errors.occurred_on} hint={byQuantity && positionKind ? 'Use a data da negociação: ela define quem tem direito a proventos.' : undefined} />

      {positionKind && byQuantity && (
        <>
          <TextField label="Quantidade" name="quantity" inputMode="decimal" autoComplete="off" autoFocus value={qtyText} onChange={(e) => onQty(e.target.value)} error={errors.quantity} hint="Use vírgula para decimais, como 10 ou 0,5." />
          <MoneyField label="Preço por unidade" name="unit_price_cents" value={priceCents} onChange={onPrice} />
        </>
      )}
      <MoneyField label={amountLabel} value={totalCents} onChange={onTotal} error={errors.amount_cents} autoFocus={!(positionKind && byQuantity)} />
      {positionKind && <MoneyField label="Taxas e corretagem (opcional)" name="fees_cents" value={feesCents} onChange={setFeesCents} hint="Já estão dentro do valor acima; servem só de registro." />}
      {incomeKind && <MoneyField label="IR retido (opcional)" name="tax_cents" value={taxCents} onChange={setTaxCents} hint="Só de registro: o valor acima já é o líquido recebido." />}

      <SelectField label={isCapitalIn(kind) ? 'Debitar da carteira' : 'Creditar na carteira'} name="wallet_id" value={wallet} onChange={(e) => setWalletId(e.target.value)} error={errors.wallet_id} hint={`${walletHint(kind)} Sem carteira, nenhum saldo do app muda.`}>
        <option value="">Não lançar em carteira</option>
        {usable.map((w) => <option key={w.id} value={w.id}>{w.name} · {formatCents(w.balanceCents)}</option>)}
      </SelectField>
      <TextField label="Observação (opcional)" name="note" autoComplete="off" error={errors.note} />

      {record.isError && <Notice tone="error">{friendlyError(record.error)}</Notice>}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={record.isPending}>Registrar</Button>
      </div>
    </form>
  )
}

export function MovementSheet({ investment, open, onClose, initialKind }: { investment: Investment; open: boolean; onClose: () => void; initialKind?: MovementKind | undefined }) {
  return (
    <Sheet open={open} onClose={onClose} title={`Novo movimento · ${investment.name}`}>
      <Form investment={investment} initialKind={initialKind} onClose={onClose} />
    </Sheet>
  )
}
