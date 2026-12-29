import type { Metadata, Viewport } from 'next'
import './style.css'

export const viewport: Viewport = { themeColor: '#111013' }

export const metadata: Metadata = {
  manifest: '/site.webmanifest?v=30c5e513',
  icons: {
    icon: [
      { url: '/favicon.ico?v=30c5e513', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
      { url: '/favicon-192x192.png?v=30c5e513', sizes: '192x192', type: 'image/png' },
      { url: '/favicon-32x32.png?v=30c5e513', sizes: '32x32', type: 'image/png' },
    ],
    apple: { url: '/apple-touch-icon.png?v=30c5e513', sizes: '180x180', type: 'image/png' },
  },
  title: 'Portal de Instructores | XDAW',
  description: 'Espacio oficial de instructores de Exotic Dance Workout.',
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="es-CL"><body><a className="skip" href="#contenido">Ir al contenido</a>{children}</body></html>
}
