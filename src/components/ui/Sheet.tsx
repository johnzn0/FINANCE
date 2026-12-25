import { X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Button } from './Button'
import { AUTOFOCUS_ATTR } from './Field'

/** Campos em que a pessoa digita. Trocar uma opção ou a data não pede confirmação ao fechar. */
const notTyped = ['radio', 'checkbox', 'date', 'hidden']
const isTyped = (t: EventTarget) => t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !notTyped.includes(t.type))

/** Pergunta sobre a janela aberta, em um <dialog> próprio por cima dela. */
function ConfirmDiscard({ onKeep, onDiscard }: { onKeep: () => void; onDiscard: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => { ref.current?.showModal() }, [])
  const keep = () => {
    ref.current?.close()
    onKeep()
  }
  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-labelledby={titleId}
      className="sheet m-auto w-[min(22rem,calc(100vw-2.5rem))] rounded-sheet border border-reef bg-harbor p-5 text-foam"
      onCancel={(e) => { e.preventDefault(); e.stopPropagation(); keep() }}
      onClose={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape') { e.preventDefault(); keep() }
      }}
      onClick={(e) => { if (e.target === ref.current) keep() }}
    >
      <h2 id={titleId} className="text-lg font-semibold">Descartar o que você digitou?</h2>
      <div className="mt-5 flex flex-col gap-2">
        <Button onClick={keep}>Continuar editando</Button>
        <Button variant="danger" onClick={onDiscard}>Descartar</Button>
      </div>
    </dialog>
  )
}

/**
 * Janela modal sobre o <dialog> nativo: foco preso, leitor de tela anuncia o título. No celular ela sobe do
 * fim da tela e acompanha o teclado. Fechar com algo digitado (Fechar, Esc, tocar fora, voltar) pergunta antes.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const typed = useRef(false)
  const lastField = useRef<HTMLElement | null>(null) // tocar fora tira o foco do campo antes da pergunta
  const [confirming, setConfirming] = useState(false)
  const titleId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      typed.current = false
      dialog.showModal()
      // O autoFocus do React roda com a janela ainda fechada e se perde; showModal focaria o "Fechar".
      dialog.querySelector<HTMLElement>(`[${AUTOFOCUS_ATTR}]`)?.focus()
    }
    if (!open) {
      setConfirming(false)
      if (dialog.open) dialog.close()
    }
  }, [open])

  // O teclado do celular cobre a página sem mudar o tamanho dela: a parte visível vem do visualViewport.
  useEffect(() => {
    const vv = window.visualViewport
    const style = ref.current?.style
    if (!open || !vv || !style) return
    const fit = () => {
      if (vv.scale > 1.01) return // zoom de pinça, não teclado
      style.setProperty('--sheet-h', `${Math.round(vv.height)}px`)
      style.setProperty('--sheet-bottom', `${Math.max(0, Math.round(window.innerHeight - vv.offsetTop - vv.height))}px`)
    }
    fit()
    vv.addEventListener('resize', fit)
    vv.addEventListener('scroll', fit)
    return () => {
      vv.removeEventListener('resize', fit)
      vv.removeEventListener('scroll', fit)
    }
  }, [open])

  const requestClose = () => (typed.current ? setConfirming(true) : onClose())

  return (
    <dialog
      ref={ref}
      className={cn(
        'sheet bottom-[var(--sheet-bottom,0px)] max-h-[calc(var(--sheet-h,100dvh)-0.75rem)] overflow-y-auto overscroll-contain border border-reef bg-harbor p-0 text-foam',
        'mx-0 mb-0 mt-auto w-full max-w-none rounded-t-sheet border-b-0',
        'sm:m-auto sm:w-[min(32rem,calc(100vw-1.5rem))] sm:rounded-sheet sm:border-b',
      )}
      aria-labelledby={titleId}
      onClose={onClose}
      onCancel={(e) => { e.preventDefault(); requestClose() }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault() // sem isto, o segundo Esc fecharia sem passar pela pergunta
        requestClose()
      }}
      onChange={(e) => { if (isTyped(e.target)) typed.current = true }}
      onFocus={(e) => { if (isTyped(e.target)) lastField.current = e.target }}
      onClick={(e) => { if (e.target === ref.current) requestClose() }}
    >
      <div className="px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-2 sm:p-6">
        <div className="mb-2 flex items-center justify-between gap-4 sm:mb-4">
          <h2 id={titleId} className="min-w-0 break-words text-xl font-semibold">
            {title}
          </h2>
          <button type="button" onClick={requestClose} aria-label="Fechar" className="-mr-3 grid size-11 shrink-0 place-items-center rounded-full text-fog hover:bg-tide hover:text-foam">
            <X className="size-5" aria-hidden />
          </button>
        </div>
        {open && children}
      </div>
      {open && confirming && <ConfirmDiscard onKeep={() => { setConfirming(false); lastField.current?.focus() }} onDiscard={onClose} />}
    </dialog>
  )
}

/** Rodapé preso ao fim da janela: a ação principal fica à vista com o teclado aberto. Último item do formulário. */
export function SheetFooter({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        'sticky bottom-0 z-10 -mx-5 -mb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-reef bg-harbor px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3',
        'sm:-mx-6 sm:-mb-6 sm:px-6 sm:pb-4',
        className,
      )}
    >
      {children}
    </div>
  )
}
