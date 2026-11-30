import type { Metadata } from 'next'
import './style.css'

export const metadata: Metadata = {
  title: 'Portal de Instructores | XDAW',
  description: 'Espacio oficial de instructores de Exotic Dance Workout.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es-CL"><body><a className="skip" href="#contenido">Ir al contenido</a>{children}</body></html>
}
