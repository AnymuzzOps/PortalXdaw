'use client'

import { useRef, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import Link from './portal-link'
import { Wallet, ChartColumn, Ticket, CalendarDays, Activity, ArrowUpRight, CircleUserRound, Clapperboard, FileText, LayoutDashboard, LogIn, LogOut, Menu, ShieldCheck } from 'lucide-react'
import { logout } from '../app/actions'

const navigation = [
  ['', 'Inicio', LayoutDashboard],
  ['/perfil', 'Mi perfil', CircleUserRound],
  ['/videos', 'Videos', Clapperboard],
  ['/documentos', 'Documentos', FileText],
  ['/licencias', 'Mi licencia', Activity],
  ['/pagos', 'Mis pagos', Wallet],
  ['/clases', 'Mis clases', CalendarDays],
  ['/reservas', 'Reservas', Ticket],
  ['/estadisticas', 'Estadísticas', ChartColumn],
  ['/admin', 'Administración', ShieldCheck],
] as const

export function Brand({ href = '/' }: { href?: string }) {
  return <Link href={href} className="brand"><img src="/brand/xdaw-logo.webp" alt="XDAW" width={1636} height={336} /></Link>
}

export function Shell({ reservations, classes, children, base, admin, name }: {
  reservations: boolean; classes: boolean; children: React.ReactNode; base: string; admin: boolean; name: string
}) {
  const current = usePathname().slice(base.length)
  const section = navigation.find(([path]) => path === current || (path === '/admin' && current.startsWith('/admin/')))?.[1]
  const mobile = useRef<HTMLDetailsElement>(null)
  useEffect(() => { mobile.current?.removeAttribute('open') }, [current])
  const demo = base === '/demo'
  const compactLabels: Record<string,string> = { '/pagos':'Pagos', '/perfil': 'Perfil', '/documentos': 'Docs', '/licencias': 'Licencia', '/clases': 'Clases', '/admin': 'Admin' }
  const menu = (compact = false) => navigation.filter(([path]) =>
    (path !== '/pagos' || (!demo && !admin)) && (path !== '/admin' || admin) && (path !== '/clases' || classes) &&
    (!['/reservas','/estadisticas'].includes(path) || reservations)
  ).map(([path, label, Icon]) => {
    const active = current === path || (path === '/admin' && current.startsWith('/admin/'))
    return <Link key={path} href={base + path} onNavigate={() => mobile.current?.removeAttribute('open')} aria-current={active ? 'page' : undefined}><Icon size={18} aria-hidden="true" />{compact && compactLabels[path] || label}</Link>
  })
  return <div className="shell">
    <aside className="sidebar"><Brand href={base} /><nav aria-label="Principal">{menu()}</nav><div className="side-bottom">
      <a href="https://anymuzzops.github.io/xdaw/">Web oficial <ArrowUpRight size={15} /></a>
      {demo ? <Link href="/acceso"><LogIn size={17} /> Iniciar sesión</Link> : <form action={logout}><button className="quiet"><LogOut size={17} /> Cerrar sesión</button></form>}
    </div></aside>
    <div className="workspace">
      <header className="topbar">
        <Brand href={base} />
        <div className="desktop-crumb">Portal <span>/</span> <strong>{section}</strong></div>
        <details className="mobile-menu" ref={mobile} onKeyDown={event => {
          if (event.key === 'Escape') {
            event.currentTarget.open = false
            event.currentTarget.querySelector('summary')?.focus()
          }
        }}><summary><Menu size={22} /><span className="menu-label">Menú</span> <span className="section-name">{section}</span></summary><nav aria-label="Principal móvil">{menu()}{demo ? <Link href="/acceso">Iniciar sesión</Link> : <form action={logout}><button className="quiet">Cerrar sesión</button></form>}</nav></details>
        <div className="top-account">{demo && <span className="tag turquoise">Modo demostración</span>}<Link className="avatar" href={base + '/perfil'} aria-label={'Perfil de ' + name}>{name.split(' ').slice(0, 2).map(word => word[0]).join('')}</Link></div>
      </header>
      <main className="content" id="contenido">{children}</main>
      <footer>© {new Date().getFullYear()} XDAW <a href="mailto:contacto@xdaw.cl">Soporte</a></footer>
    </div>
    <nav className="dock" aria-label="Accesos móviles">{menu(true)}</nav>
  </div>
}

export function Heading({ title, description }: { title: string; description: string }) {
  return <div className="heading"><h1>{title}</h1><p>{description}</p></div>
}
