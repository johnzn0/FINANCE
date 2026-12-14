import { vi } from 'vitest'

type Listener = (event: string, session: unknown) => void

/**
 * Cliente Supabase falso, só com o que o fluxo de senha usa. `emit` simula eventos do onAuthStateChange
 * (ex.: PASSWORD_RECOVERY ao abrir o link do e-mail).
 */
export function createSupabaseAuthMock() {
  const listeners: Listener[] = []
  const auth = {
    onAuthStateChange: vi.fn((cb: Listener) => {
      listeners.push(cb)
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }),
    initialize: vi.fn(() => Promise.resolve({ error: null })),
    getSession: vi.fn(() => Promise.resolve({ data: { session: null as unknown }, error: null })),
    resetPasswordForEmail: vi.fn((_email: string, _opts?: unknown) => Promise.resolve({ data: {}, error: null as unknown })),
    updateUser: vi.fn((_attrs: unknown) => Promise.resolve({ data: {}, error: null as unknown })),
    signOut: vi.fn((_opts?: unknown) => Promise.resolve({ error: null as unknown })),
  }
  return {
    supabase: { auth },
    emit(event: string, session: unknown) {
      for (const cb of listeners) cb(event, session)
    },
  }
}

export function authError(code: string, message: string) {
  return Object.assign(new Error(message), { name: 'AuthApiError', code, status: 400 })
}
