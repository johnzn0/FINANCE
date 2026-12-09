import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { friendlyError } from '@/lib/errors'
import { parseForm, walletSchema } from '@/lib/schemas'
import type { FieldErrors } from '@/lib/schemas'
import { useFamily } from '@/features/families/hooks'
import { kindLabel } from './labels'
import { useCreateWallet } from './hooks'
import type { WalletKind } from '@/types/domain'

const kinds: WalletKind[] = ['bank_account', 'meal_voucher', 'cash', 'other']

export function CreateWalletDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const family = useFamily()
  const create = useCreateWallet()
  const [errors, setErrors] = useState<FieldErrors>({})

  function close() {
    create.reset()
    setErrors({})
    onClose()
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const parsed = parseForm(walletSchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    create.mutate({ familyId: family.familyId, ...parsed.data, visibility: 'private' }, { onSuccess: close })
  }

  return (
    <Sheet open={open} onClose={close} title="Nova carteira">
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <TextField label="Nome" name="name" autoComplete="off" error={errors.name} />
        <SelectField
          label="Tipo"
          name="kind"
          defaultValue="bank_account"
          error={errors.kind}
          hint="O vale-alimentação tem saldo próprio e nunca se mistura com o dinheiro da conta."
        >
          {kinds.map((k) => (
            <option key={k} value={k}>
              {kindLabel[k]}
            </option>
          ))}
        </SelectField>
        <p className="text-sm text-fog">A carteira será privada: só você vê o saldo e as movimentações.</p>
        {create.isError && <Notice tone="error">{friendlyError(create.error)}</Notice>}
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={close}>
            Cancelar
          </Button>
          <Button type="submit" loading={create.isPending}>
            Criar carteira
          </Button>
        </div>
      </form>
    </Sheet>
  )
}
