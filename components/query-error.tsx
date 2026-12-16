'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'

export function QueryError() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return <section className="panel form-panel">
    <h1 role="alert">No se pudo cargar la sección</h1>
    <button className="button secondary spaced" disabled={pending} aria-busy={pending}
      onClick={() => startTransition(() => router.refresh())}>
      {pending ? 'Cargando…' : 'Volver a intentar'}
    </button>
  </section>
}
