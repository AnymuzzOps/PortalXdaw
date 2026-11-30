'use client'

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main id="contenido" className="loading"><h1>No se pudo cargar la página</h1><button className="button primary" onClick={reset}>Volver a intentar</button></main>
}
