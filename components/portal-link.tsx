'use client'

import Link, { useLinkStatus } from 'next/link'

function Pending() {
  const { pending } = useLinkStatus()
  return pending ? <span className="nav-pending" role="status" aria-label="Cargando sección" /> : null
}

export default function PortalLink({ children, ...props }: React.ComponentProps<typeof Link>) {
  return <Link {...props}>{children}<Pending /></Link>
}
