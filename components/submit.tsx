'use client'

import { useFormStatus } from 'react-dom'
import { ArrowRight } from 'lucide-react'

export function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return <button className="button primary" disabled={pending} aria-busy={pending}>{pending ? 'Enviando…' : label} <ArrowRight size={16} /></button>
}

export function SaveButton({ children, secondary = false }: { children: React.ReactNode; secondary?: boolean }) {
  const { pending } = useFormStatus()
  return <button className={secondary ? 'button secondary' : 'button primary'} disabled={pending} aria-busy={pending}>
    {pending ? 'Procesando…' : children}
  </button>
}
