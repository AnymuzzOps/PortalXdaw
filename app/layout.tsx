import type { Metadata, Viewport } from 'next'
import './style.css'

export const viewport: Viewport = { themeColor: '#111013' }

export const metadata: Metadata = {
  icons: { icon: { url: '/brand/xdaw-logo.webp', type: 'image/webp' } },
  title: 'Portal de Instructores | XDAW',
  description: 'Espacio oficial de instructores de Exotic Dance Workout.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es-CL"><body><a className="skip" href="#contenido">Ir al contenido</a>{children}</body></html>
}
