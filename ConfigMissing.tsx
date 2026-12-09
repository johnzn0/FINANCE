import { Logo } from '@/components/ui/Logo'

export function ConfigMissing() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-10">
      <Logo />
      <h1 className="mt-10 text-3xl font-semibold">Falta conectar o Supabase</h1>
      <p className="mt-3 text-fog">
        O app não encontrou as variáveis do projeto. Copie <code className="text-foam">.env.example</code> para{' '}
        <code className="text-foam">.env.local</code>, preencha <code className="text-foam">VITE_SUPABASE_URL</code> e{' '}
        <code className="text-foam">VITE_SUPABASE_PUBLISHABLE_KEY</code> e reinicie o servidor.
      </p>
      <p className="mt-3 text-sm text-fog">Use somente a chave pública. A chave secreta (service_role) nunca deve entrar no frontend.</p>
    </main>
  )
}
