const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
// A chave pública (publishable ou, no formato antigo, anon) é segura no navegador: a proteção está na RLS.
const key = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY) as
  | string
  | undefined

export const env = {
  supabaseUrl: url?.trim() ?? '',
  supabaseKey: key?.trim() ?? '',
}

export const isConfigured = Boolean(env.supabaseUrl && env.supabaseKey)
