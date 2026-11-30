'use client'

import { useFormStatus } from 'react-dom'
import { ArrowRight } from 'lucide-react'

export function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return <button className="button primary" disabled={pending} aria-busy={pending}>{pending ? 'Enviando…' : label} <ArrowRight size={16} /></button>
}
