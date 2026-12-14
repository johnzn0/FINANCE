import { useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { MoneyField } from '@/components/ui/MoneyField'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { useFamily, useFamilyMembers } from '@/features/families/hooks'
import { divToCents, mulToCents, parseDecimal } from '@/lib/decimal'
import { todayISO } from '@/lib/dates'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { initialPositionSchema, investmentSchema, parseForm } from '@/lib/schemas'
import { useFieldErrors, fieldNameOf } from '@/lib/useFieldErrors'
import type { Investment, InvestmentCategory, ValuationMode, WalletVisibility } from '@/types/domain'
import { PartialCreateError, useCreateInvestment, useUpdateInvestment } from './hooks'
import { categoryLabel, categoryOrder, defaultMode, indexLabel, isFixedIncome, modeIsChoosable, tickerRequired, usesTicker } from './labels'

function Form({ investment, onClose }: { investment?: Investment | undefined; onClose: () => void }) {
  const editing = investment !== undefined
  const family = useFamily()
  const members = useFamilyMembers(family.familyId)
  const create = useCreateInvestment()
  const update = useUpdateInvestment()
  const toast = useToast()
  const navigate = useNavigate()
  const requestId = useRef(newRequestId())
  const { errors, setErrors, clear } = useFieldErrors()

  const [category, setCategory] = useState<InvestmentCategory>(investment?.category ?? 'stock')
  const [mode, setMode] = useState<ValuationMode>(investment?.valuationMode ?? 'unit_price')
  const [visibility, setVisibility] = useState<WalletVisibility>(investment?.visibility ?? 'private')
  const [hasPosition, setHasPosition] = useState(false)
  const [qtyText, setQtyText] = useState('')
  const [priceCents, setPriceCents] = useState(0)
  const [totalCents, setTotalCents] = useState(0)
  const [partialId, setPartialId] = useState<string | null>(null)

  const canShare = family.role === 'admin' || family.canCreateSharedWallets
  const byQuantity = mode === 'unit_price'
  const error = create.error ?? update.error
  const pending = create.isPending || update.isPending

  // quantidade × preço médio = total; mexer em um recalcula o outro
  const onQty = (text: string) => {
    setQtyText(text)
    const q = parseDecimal(text)
    if (q === null || q <= 0n) return
    if (priceCents > 0) setTotalCents(mulToCents(q, priceCents))
    else if (totalCents > 0) setPriceCents(divToCents(totalCents, q))
  }
  const onPrice = (cents: number) => {
    setPriceCents(cents)
    const q = parseDecimal(qtyText)
    if (q !== null && q > 0n) setTotalCents(mulToCents(q, cents))
    clear('quantity')
  }
  const onTotal = (cents: number) => {
    setTotalCents(cents)
    const q = parseDecimal(qtyText)
    if (q !== null && q > 0n) setPriceCents(divToCents(cents, q))
    clear('amount_cents')
  }

  const holders = useMemo(() => members.data ?? [], [members.data])

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    create.reset()
    update.reset()

    const parsed = parseForm(investmentSchema(category), form)
    let errs = parsed.ok ? {} : parsed.errors
    const initialParsed = !editing && hasPosition ? parseForm(initialPositionSchema({ needsQuantity: byQuantity }), form) : null
    if (initialParsed && !initialParsed.ok) errs = { ...errs, ...initialParsed.errors }
    if (!parsed.ok || (initialParsed && !initialParsed.ok)) return setErrors(errs)
    setErrors({})
    const d = parsed.data
    const rate = isFixedIncome(category) ? d.contracted_rate_pct : null

    if (editing) {
      update.mutate(
        {
          id: investment.id, name: d.name, ticker: usesTicker(category) ? d.ticker : null, institution: d.institution,
          holderId: investment.visibility === 'shared' ? d.holder_id : null, contractedRatePct: rate,
          indexKind: isFixedIncome(category) ? d.index_kind : null, maturityOn: isFixedIncome(category) ? d.maturity_on : null, notes: d.notes,
        },
        { onSuccess: () => { toast('Investimento atualizado.'); onClose() } },
      )
      return
    }

    const initial = initialParsed && initialParsed.ok
      ? {
          kind: byQuantity ? ('buy' as const) : ('contribution' as const),
          occurredOn: initialParsed.data.occurred_on, amountCents: initialParsed.data.amount_cents,
          quantity: byQuantity ? initialParsed.data.quantity : null, feesCents: 0, taxWithheldCents: 0, walletId: null, note: null,
          requestId: requestId.current,
        }
      : null

    create.mutate(
      {
        investment: {
          name: d.name, category, visibility, valuationMode: mode, ticker: usesTicker(category) ? d.ticker : null,
          institution: d.institution, holderId: visibility === 'shared' ? d.holder_id : null, contractedRatePct: rate,
          indexKind: isFixedIncome(category) ? d.index_kind : null, maturityOn: isFixedIncome(category) ? d.maturity_on : null, notes: d.notes,
        },
        initial,
      },
      {
        onSuccess: (id) => { toast('Investimento cadastrado.'); onClose(); void navigate(`/investimentos/${id}`) },
        onError: (err) => { if (err instanceof PartialCreateError) setPartialId(err.investmentId) },
      },
    )
  }

  if (partialId) {
    return (
      <div className="space-y-4">
        <Notice tone="error">
          O investimento foi criado, mas a posição inicial não foi registrada
          {create.error instanceof PartialCreateError ? `: ${friendlyError(create.error.cause)}` : '.'} Abra o investimento e use "Novo movimento".
        </Notice>
        <Button onClick={() => { onClose(); void navigate(`/investimentos/${partialId}`) }}>Abrir investimento</Button>
      </div>
    )
  }

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <TextField label="Nome" name="name" autoComplete="off" defaultValue={investment?.name ?? ''} error={errors.name} />

      {editing ? (
        <p className="text-sm text-fog">{categoryLabel[category]} · a categoria não muda depois de cadastrada.</p>
      ) : (
        <>
          <SelectField
            label="Categoria"
            name="category"
            value={category}
            onChange={(e) => {
              const c = e.target.value as InvestmentCategory
              setCategory(c)
              setMode(defaultMode(c))
            }}
            error={errors.category}
          >
            {categoryOrder.map((c) => <option key={c} value={c}>{categoryLabel[c]}</option>)}
          </SelectField>
          {modeIsChoosable(category) ? (
            <SelectField label="Como você controla" name="valuation_mode" value={mode} onChange={(e) => setMode(e.target.value as ValuationMode)} hint="Por cotas, você informa quantidade e preço; por valor, só quanto está aplicado.">
              <option value="total_value">Por valor total</option>
              <option value="unit_price">Por quantidade e preço</option>
            </SelectField>
          ) : (
            <input type="hidden" name="valuation_mode" value={mode} />
          )}
        </>
      )}

      {usesTicker(category) && (
        <TextField
          label="Código (ticker)" name="ticker" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          defaultValue={investment?.ticker ?? ''} placeholder="Ex.: PETR4" error={errors.ticker}
          hint={tickerRequired(category) ? 'Obrigatório. Os proventos automáticos usam este código.' : 'Opcional.'}
        />
      )}
      <TextField label="Instituição ou corretora" name="institution" autoComplete="off" defaultValue={investment?.institution ?? ''} error={errors.institution} />

      {!editing && (
        <SelectField
          label="Quem enxerga" name="visibility" value={visibility} onChange={(e) => setVisibility(e.target.value as WalletVisibility)}
          hint={visibility === 'private' ? 'Só você. O administrador do núcleo não vê.' : 'Você escolhe depois quem participa e com qual permissão.'}
        >
          <option value="private">Só eu</option>
          <option value="shared" disabled={!canShare}>Compartilhado{canShare ? '' : ' (peça permissão ao administrador)'}</option>
        </SelectField>
      )}
      {(editing ? investment.visibility : visibility) === 'shared' && (
        <SelectField label="Titular" name="holder_id" defaultValue={investment?.holderId ?? ''} error={errors.holder_id} hint="Só um rótulo: quem aparece como dono do investimento.">
          <option value="">Sem titular definido</option>
          {holders.map((m) => <option key={m.userId} value={m.userId}>{m.displayName}</option>)}
        </SelectField>
      )}

      {isFixedIncome(category) && (
        <fieldset className="space-y-5 rounded-row border border-reef p-4">
          <legend className="px-2 text-sm font-medium text-fog">Renda fixa (opcional)</legend>
          <TextField label="Taxa contratada (%)" name="contracted_rate_pct" inputMode="decimal" autoComplete="off" defaultValue={investment?.contractedRatePct?.toString().replace('.', ',') ?? ''} placeholder="Ex.: 110 ou 12,5" error={errors.contracted_rate_pct} />
          <SelectField label="Indexador" name="index_kind" defaultValue={investment?.indexKind ?? ''} error={errors.index_kind}>
            <option value="">Não informar</option>
            {(Object.keys(indexLabel) as Array<keyof typeof indexLabel>).map((k) => <option key={k} value={k}>{indexLabel[k]}</option>)}
          </SelectField>
          <TextField label="Vencimento" name="maturity_on" type="date" defaultValue={investment?.maturityOn ?? ''} error={errors.maturity_on} />
        </fieldset>
      )}

      <TextField label="Observações (opcional)" name="notes" autoComplete="off" defaultValue={investment?.notes ?? ''} error={errors.notes} />

      {!editing && (
        <div className="space-y-5 rounded-row border border-reef p-4">
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
            <input type="checkbox" checked={hasPosition} onChange={(e) => setHasPosition(e.target.checked)} className="size-5 accent-[var(--color-accent)]" />
            Já tenho este investimento
          </label>
          {hasPosition && (
            <>
              <p className="text-sm text-fog">Registra a posição que você já tem como a primeira compra. Nenhuma carteira é debitada.</p>
              <TextField label="Data da aquisição" name="occurred_on" type="date" defaultValue={todayISO()} min="2000-01-01" error={errors.occurred_on} />
              {byQuantity && (
                <>
                  <TextField label="Quantidade" name="quantity" inputMode="decimal" autoComplete="off" value={qtyText} onChange={(e) => { onQty(e.target.value) }} error={errors.quantity} hint="Use vírgula para decimais, como 10 ou 0,5." />
                  <MoneyField label="Preço médio de aquisição" name="price_cents" value={priceCents} onChange={onPrice} />
                </>
              )}
              <MoneyField label={byQuantity ? 'Valor total investido' : 'Valor investido'} value={totalCents} onChange={onTotal} error={errors.amount_cents} />
            </>
          )}
        </div>
      )}

      {error && !(error instanceof PartialCreateError) && <Notice tone="error">{friendlyError(error)}</Notice>}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={pending}>{editing ? 'Salvar' : 'Cadastrar'}</Button>
      </div>
    </form>
  )
}

export function InvestmentForm({ open, onClose, investment }: { open: boolean; onClose: () => void; investment?: Investment | undefined }) {
  return (
    <Sheet open={open} onClose={onClose} title={investment ? 'Editar investimento' : 'Novo investimento'}>
      <Form investment={investment} onClose={onClose} />
    </Sheet>
  )
}
