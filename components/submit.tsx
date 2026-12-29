'use client'

import { useEffect, useRef } from 'react'
import { useFormStatus } from 'react-dom'
import { ArrowRight } from 'lucide-react'

export function Submit({ label }: { label: string }) {
  const { pending } = useFormStatus()
  return <button className="button primary" disabled={pending} aria-busy={pending}>{pending ? 'Enviando…' : label} <ArrowRight size={16} /></button>
}

export function SaveButton({ children, secondary = false }: { children: React.ReactNode; secondary?: boolean }) {
  const { pending } = useFormStatus()
  const button = useRef<HTMLButtonElement>(null)
  const submitted = useRef(false)
  useEffect(() => {
    if (submitted.current && !pending) button.current?.closest<HTMLDialogElement>('dialog[data-action]')?.close()
    submitted.current = pending
  }, [pending])
  return <button ref={button} className={secondary ? 'button secondary' : 'button primary'} disabled={pending} aria-busy={pending}>
    {pending ? 'Procesando…' : children}
  </button>
}
