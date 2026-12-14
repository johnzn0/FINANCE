import { supabase } from '@/lib/supabase'

/**
 * Recuperação de senha. Único ponto desta área que fala com o Supabase Auth para esse fluxo.
 *
 * Como funciona a "sessão de recuperação": ao abrir o link do e-mail, o cliente do Supabase lê o token da
 * URL, cria uma sessão e emite PASSWORD_RECOVERY. Esse evento pode sair antes de o React montar a tela,
 * por isso o ouvinte é registrado aqui, no carregamento do módulo, e guarda uma marca no sessionStorage
 * (sobrevive a recarregar a página, some ao fechar a aba). A marca só vale para o mesmo usuário da sessão.
 */
const RECOVERY_KEY = 'ao-finance:password-recovery'

function readMark(): string | null {
  try {
    return window.sessionStorage.getItem(RECOVERY_KEY)
  } catch {
    return null
  }
}

function writeMark(userId: string | null) {
  try {
    if (userId) window.sessionStorage.setItem(RECOVERY_KEY, userId)
    else window.sessionStorage.removeItem(RECOVERY_KEY)
  } catch {
    // sessionStorage indisponível (modo privado restrito): segue só com o evento desta carga da página.
  }
}

// Só atualiza a marca: callbacks de onAuthStateChange não podem chamar o Supabase (risco de deadlock).
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'PASSWORD_RECOVERY' && session) writeMark(session.user.id)
  if (event === 'SIGNED_OUT') writeMark(null)
})

/**
 * Pede o link de redefinição. Resolve igual para e-mail cadastrado ou não: quem chama não consegue
 * distinguir os dois casos (evita revelar quais e-mails têm conta). Só falha por limite de envio,
 * rede ou erro do servidor.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${window.location.origin}/redefinir-senha`,
  })
  if (error && error.code !== 'user_not_found' && error.code !== 'email_address_not_authorized') throw error
}

/**
 * Há uma sessão de recuperação válida? Espera o cliente terminar de ler a URL (initialize) e mais um
 * ciclo do event loop, porque o Supabase emite PASSWORD_RECOVERY num setTimeout logo depois.
 */
export async function hasRecoverySession(): Promise<boolean> {
  await supabase.auth.initialize()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const { data } = await supabase.auth.getSession()
  const mark = readMark()
  return Boolean(data.session && mark && data.session.user.id === mark)
}

/** Grava a nova senha e encerra a sessão de recuperação: a pessoa entra de novo com a senha nova. */
export async function updatePasswordAndSignOut(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
  writeMark(null)
  // A senha já foi trocada; se o signOut falhar (rede), a sessão local é descartada mesmo assim.
  const { error: signOutError } = await supabase.auth.signOut({ scope: 'local' })
  if (signOutError) console.warn('signOut após redefinir senha falhou', signOutError)
}
