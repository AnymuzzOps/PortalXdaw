export function PdfLinks({ id }: { id: string }) {
  const href = '/portal/emisiones/' + id
  return <div className="issued-actions">
    <a className="inline-link" href={href} target="_blank" rel="noopener">Ver PDF</a>
    <a className="inline-link" href={href+'?descargar'} download>Descargar PDF</a>
  </div>
}
