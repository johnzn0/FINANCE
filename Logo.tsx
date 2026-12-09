export function LogoMark({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <rect width="64" height="64" rx="14" fill="#162a47" />
      <path d="M10 46 L22 18 L34 46 M14.5 38 H29.5" fill="none" stroke="#3fdb9a" strokeWidth="5.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="46" cy="32" r="10.5" fill="none" stroke="#e8eef7" strokeWidth="5.2" />
    </svg>
  )
}

export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark />
      <span className="font-display text-xl font-semibold tracking-tight">AO Finance</span>
    </span>
  )
}
