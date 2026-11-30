import Link from 'next/link'

export default function NotFound() {
  return <main id="contenido" className="loading"><h1>Página no encontrada</h1><Link className="button primary" href="/">Volver al inicio</Link></main>
}
