import type { ReactNode } from 'react'
import { Logo } from '@/components/ui/Logo'

export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 py-10">
      <Logo />
      <h1 className="mt-10 text-3xl font-semibold">{title}</h1>
      {subtitle && <p className="mt-2 text-fog">{subtitle}</p>}
      <div className="mt-8">{children}</div>
      <p className="mt-8 text-sm text-fog">{footer}</p>
    </main>
  )
}
