import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { Notice } from '@/components/ui/Notice'
import { Sheet } from '@/components/ui/Sheet'
import { useToast } from '@/components/ui/Toast'
import { cn } from '@/lib/cn'
import { friendlyError } from '@/lib/errors'
import { newRequestId } from '@/lib/ids'
import { categorySchema, parseForm } from '@/lib/schemas'
import { fieldNameOf, useFieldErrors } from '@/lib/useFieldErrors'
import type { Category } from '@/types/domain'
import { categoryColors, categoryIcons, colorTextOf } from './catalog'
import { useCreateCategory, useSetCategoryArchived, useUpdateCategory } from './hooks'
import { isInSystemUse } from './labels'

const option =
  'flex cursor-pointer items-center justify-center rounded-field border transition-colors ' +
  'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent'

function Form({ category, defaultKind, onClose }: { category?: Category | undefined; defaultKind: Category['kind']; onClose: () => void }) {
  const create = useCreateCategory()
  const update = useUpdateCategory()
  const archive = useSetCategoryArchived()
  const toast = useToast()
  const requestId = useRef(newRequestId())
  const { errors, setErrors, clear } = useFieldErrors()
  const [icon, setIcon] = useState(category?.icon ?? 'tag')
  const [color, setColor] = useState(category?.color ?? 'blue')
  const [confirming, setConfirming] = useState(false)
  const isDefault = category?.systemKey != null
  const error = create.error ?? update.error ?? archive.error

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    create.reset()
    update.reset()
    archive.reset()
    const parsed = parseForm(categorySchema, e.currentTarget)
    if (!parsed.ok) return setErrors(parsed.errors)
    setErrors({})
    if (category) {
      update.mutate({ ...parsed.data, id: category.id }, { onSuccess: () => { toast('Categoria atualizada.'); onClose() } })
    } else {
      create.mutate({ ...parsed.data, requestId: requestId.current }, { onSuccess: () => { toast('Categoria criada.'); onClose() } })
    }
  }

  function setArchived(archived: boolean) {
    if (!category) return
    archive.mutate({ id: category.id, archived }, { onSuccess: () => { toast(archived ? 'Categoria arquivada.' : 'Categoria restaurada.'); onClose() } })
  }

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear(fieldNameOf(e.target))} noValidate className="space-y-5">
      <TextField label="Nome" name="name" autoComplete="off" maxLength={40} defaultValue={category?.name ?? ''} placeholder="Ex.: Academia" error={errors.name} />
      {isDefault ? (
        <input type="hidden" name="kind" value={category.kind} />
      ) : (
        <SelectField label="Tipo" name="kind" defaultValue={category?.kind ?? defaultKind} error={errors.kind} hint={category ? 'Só dá para trocar enquanto a categoria não foi usada.' : undefined}>
          <option value="expense">Despesa</option>
          <option value="income">Receita</option>
        </SelectField>
      )}

      <fieldset>
        <legend className="text-sm font-medium">Cor</legend>
        <div className="mt-1.5 grid grid-cols-8 gap-1.5">
          {Object.entries(categoryColors).map(([key, c]) => (
            <label key={key} title={c.label} className={cn(option, 'min-h-11', color === key ? 'border-accent bg-tide' : 'border-transparent hover:bg-tide/60')}>
              <input type="radio" name="color" value={key} aria-label={c.label} checked={color === key} onChange={() => setColor(key)} className="sr-only" />
              <span className={cn('size-5 rounded-full', c.bg)} aria-hidden />
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="text-sm font-medium">Ícone</legend>
        <div className="mt-1.5 grid grid-cols-6 gap-1.5 sm:grid-cols-8">
          {categoryIcons.map(({ key, label, Icon }) => (
            <label key={key} title={label} className={cn(option, 'min-h-11', icon === key ? 'border-accent bg-tide' : 'border-transparent hover:bg-tide/60')}>
              <input type="radio" name="icon" value={key} aria-label={label} checked={icon === key} onChange={() => setIcon(key)} className="sr-only" />
              <Icon className={cn('size-5', icon === key ? colorTextOf(color) : 'text-fog')} aria-hidden />
            </label>
          ))}
        </div>
      </fieldset>

      {!category && <p className="text-sm text-fog">Todas as pessoas do núcleo veem o nome da categoria e podem usá-la. Seus lançamentos continuam visíveis só para quem tem acesso à carteira.</p>}
      {error && <Notice tone="error">{friendlyError(error)}</Notice>}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose}>Cancelar</Button>
        <Button type="submit" loading={create.isPending || update.isPending}>{category ? 'Salvar' : 'Criar'}</Button>
      </div>

      {category && (
        <div className="border-t border-reef pt-5">
          {isInSystemUse(category) ? (
            <p className="text-sm text-fog">O app usa esta categoria para os proventos dos investimentos, por isso ela não pode ser arquivada.</p>
          ) : category.archived ? (
            <Button variant="secondary" loading={archive.isPending} onClick={() => setArchived(false)}>Restaurar categoria</Button>
          ) : confirming ? (
            <div className="space-y-3">
              <p className="text-sm text-fog">Ela sai das opções de novos lançamentos e compras. Os antigos continuam com ela, e dá para restaurar quando quiser.</p>
              <div className="flex justify-end gap-3">
                <Button variant="ghost" onClick={() => setConfirming(false)}>Voltar</Button>
                <Button variant="secondary" loading={archive.isPending} onClick={() => setArchived(true)}>Arquivar</Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirming(true)}>Arquivar categoria</Button>
          )}
        </div>
      )}
    </form>
  )
}

export function CategorySheet({ open, onClose, category, defaultKind }: { open: boolean; onClose: () => void; category?: Category | undefined; defaultKind: Category['kind'] }) {
  return (
    <Sheet open={open} onClose={onClose} title={category ? 'Editar categoria' : 'Nova categoria'}>
      <Form key={category?.id ?? 'new'} category={category} defaultKind={defaultKind} onClose={onClose} />
    </Sheet>
  )
}
