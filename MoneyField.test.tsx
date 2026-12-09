import { fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { MoneyField } from './MoneyField'

function Harness() {
  const [cents, setCents] = useState(0)
  return (
    <form data-testid="form">
      <MoneyField label="Valor" value={cents} onChange={setCents} />
    </form>
  )
}

describe('MoneyField', () => {
  it('começa em R$ 0,00 e os dígitos entram pela direita', () => {
    render(<Harness />)
    const input = screen.getByLabelText('Valor') as HTMLInputElement
    expect(input.value).toBe('R$ 0,00')
    fireEvent.change(input, { target: { value: `${input.value}3` } })
    expect(input.value).toBe('R$ 0,03')
    fireEvent.change(input, { target: { value: `${input.value}5` } })
    expect(input.value).toBe('R$ 0,35')
    fireEvent.change(input, { target: { value: `${input.value}00` } })
    expect(input.value).toBe('R$ 35,00')
  })

  it('apagar remove o último dígito e o formulário recebe o valor em centavos', () => {
    render(<Harness />)
    const input = screen.getByLabelText('Valor') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'R$ 0,00123' } }) // colagem
    expect(input.value).toBe('R$ 1,23')
    fireEvent.change(input, { target: { value: 'R$ 1,2' } }) // backspace
    expect(input.value).toBe('R$ 0,12')
    const hidden = screen.getByTestId('form').querySelector('input[name="amount_cents"]') as HTMLInputElement
    expect(hidden.value).toBe('12')
  })

  it('ignora letras e símbolos', () => {
    render(<Harness />)
    const input = screen.getByLabelText('Valor') as HTMLInputElement
    fireEvent.change(input, { target: { value: 'abc-+' } })
    expect(input.value).toBe('R$ 0,00')
  })
})

describe('MoneyField ao editar', () => {
  it('seleciona o valor inteiro ao receber foco, para que digitar substitua', () => {
    function Edit() {
      const [cents, setCents] = useState(3500)
      return <MoneyField label="Valor" value={cents} onChange={setCents} />
    }
    render(<Edit />)
    const input = screen.getByLabelText('Valor') as HTMLInputElement
    expect(input.value).toBe('R$ 35,00')
    input.focus()
    expect(input.selectionStart).toBe(0)
    expect(input.selectionEnd).toBe(input.value.length)
  })
})
