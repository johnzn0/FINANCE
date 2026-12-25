import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LoadError } from './LoadError'

const query = (error: Error | null = null) => ({ isError: error !== null, error, isFetching: false, refetch: vi.fn() })
const offline = () => new Error('Failed to fetch')

describe('LoadError', () => {
  it('sem erro não mostra nada', () => {
    const { container } = render(<LoadError queries={[query(), query()]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('várias falhas pelo mesmo motivo viram um aviso só', () => {
    render(<LoadError queries={[query(offline()), query(offline()), query(offline())]} />)
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.getByRole('alert').querySelectorAll('p')).toHaveLength(1)
  })

  it('motivos diferentes aparecem todos: nenhum erro fica escondido', () => {
    render(<LoadError queries={[query(offline()), query(new Error('algo inesperado'))]} />)
    expect(screen.getByRole('alert').querySelectorAll('p')).toHaveLength(2)
  })

  it('"Tentar de novo" busca só o que falhou', () => {
    const failed = query(offline())
    const ok = query()
    render(<LoadError queries={[failed, ok]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(failed.refetch).toHaveBeenCalledTimes(1)
    expect(ok.refetch).not.toHaveBeenCalled()
  })
})
