import { createClient } from '@supabase/supabase-js'
import { env, isConfigured } from './env'

/**
 * Único ponto de criação do cliente Supabase. Se as variáveis não existirem, o app mostra a tela de
 * configuração (ver ConfigMissing) em vez de quebrar; por isso o cliente usa valores neutros nesse caso.
 */
export const supabase = createClient(
  isConfigured ? env.supabaseUrl : 'http://localhost:54321',
  isConfigured ? env.supabaseKey : 'not-configured',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
)
