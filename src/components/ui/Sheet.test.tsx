import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TextField } from './Field'
import { MoneyField } from './MoneyField'
import { Sheet } from './Sheet'

// O jsdom não implementa showModal. Como o navegador: abre e põe o foco no primeiro elemento focável.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
    this.querySelector<HTMLElement>('button, input')?.focus()
  }
  HTMLDialogElement.prototype.close = function () {
    if (!this.open) return
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(() => { vi.unstubAllGlobals() })

const onClose = vi.fn()
beforeEach(() => onClose.mockReset())

function Harness({ focusMoney = false }: { focusMoney?: boolean }) {
  const [open, setOpen] = useState(true)
  const [cents, setCents] = useState(0)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Abrir</button>
      <Sheet open={open} onClose={() => { onClose(); setOpen(false) }} title="Teste">
        <TextField label="Descrição" name="description" />
        <MoneyField label="Valor" value={cents} onChange={setCents} autoFocus={focusMoney} />
      </Sheet>
    </>
  )
}

const sheet = () => screen.getByRole('dialog', { name: 'Teste' })
const type = () => fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Padaria' } })
const question = () => screen.queryByRole('alertdialog', { name: 'Descartar o que você digitou?' })

describe('Sheet: foco', () => {
  it('ao abrir, o foco vai para o campo com autoFocus, não para "Fechar"', () => {
    render(<Harness focusMoney />)
    expect(screen.getByLabelText('Valor')).toHaveFocus()
  })
  it('sem campo marcado, fica com o padrão do navegador', () => {
    render(<Harness />)
    expect(screen.getByRole('button', { name: 'Fechar' })).toHaveFocus()
  })
})

describe('Sheet: descartar o que foi digitado', () => {
  const ways: Array<[string, () => void]> = [
    ['tocar fora', () => fireEvent.click(sheet())],
    ['Fechar', () => fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))],
    ['Esc', () => fireEvent.keyDown(screen.getByLabelText('Descrição'), { key: 'Escape' })],
    ['gesto de voltar', () => fireEvent(sheet(), new Event('cancel', { cancelable: true }))],
  ]

  it.each(ways)('nada digitado: %s fecha direto', (_, close) => {
    render(<Harness />)
    close()
    expect(question()).not.toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })

  it.each(ways)('com texto digitado: %s pergunta antes e não fecha', (_, close) => {
    render(<Harness />)
    type()
    close()
    expect(question()).toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Descrição')).toHaveValue('Padaria')
  })

  it('"Continuar editando" volta ao formulário com tudo no lugar', () => {
    render(<Harness />)
    type()
    fireEvent.click(sheet())
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }))
    expect(question()).not.toBeInTheDocument()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Descrição')).toHaveValue('Padaria')
  })

  it('"Descartar" fecha, e a próxima abertura começa limpa', () => {
    render(<Harness />)
    type()
    fireEvent.click(sheet())
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }))
    expect(onClose).toHaveBeenCalled()
    onClose.mockReset()
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }))
    fireEvent.click(sheet())
    expect(question()).not.toBeInTheDocument()
    expect(onClose).toHaveBeenCalled()
  })
})

describe('Sheet: teclado aberto no celular', () => {
  it('acompanha a área visível: altura e distância do fim da tela', () => {
    const vv = Object.assign(new EventTarget(), { height: 508, offsetTop: 40, scale: 1 })
    vi.stubGlobal('visualViewport', vv)
    vi.stubGlobal('innerHeight', 844)
    render(<Harness />)
    expect(sheet().style.getPropertyValue('--sheet-h')).toBe('508px')
    expect(sheet().style.getPropertyValue('--sheet-bottom')).toBe('296px') // 844 − 40 − 508
    act(() => { Object.assign(vv, { height: 844, offsetTop: 0 }); vv.dispatchEvent(new Event('resize')) })
    expect(sheet().style.getPropertyValue('--sheet-h')).toBe('844px')
    expect(sheet().style.getPropertyValue('--sheet-bottom')).toBe('0px')
  })

  it('com zoom de pinça não mexe na janela', () => {
    vi.stubGlobal('visualViewport', Object.assign(new EventTarget(), { height: 300, offsetTop: 100, scale: 2 }))
    render(<Harness />)
    expect(sheet().style.getPropertyValue('--sheet-h')).toBe('')
  })
})
