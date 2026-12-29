import { requireAccount } from '../lib/db'
import { dateLabel, type License } from '../lib/demo'
import { Licenses } from './portal'
import Link from './portal-link'
import { PdfLinks } from './pdf-links'

type Props = {
  licenses?: (License & { instructor_id:string })[]
  offset?: string
}

export async function IssuedDocuments({ licenses=[], offset }: Props) {
  const { db, user } = await requireAccount()
  const start = /^\d{1,6}$/.test(offset || '') ? Number(offset) : 0
  const size = 20
  const path = '/portal/licencias'
  const today = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Santiago' }).format(new Date())
  const query = db.from('issued_documents').select('id,kind,holder,level_name,issued,expires,revoked_at,licenses(starts)')
  // Only prior versions and certificates belong in the personal history.
  query.eq('instructor_id',user.id).or('kind.eq.certificate,revoked_at.not.is.null')
  const [{ data, error }, pdfs] = await Promise.all([
    query.order('created_at',{ascending:false}).order('id').range(start,start+size),
    db.from('issued_documents').select('id,license_id')
      .eq('instructor_id',user.id).eq('kind','license').is('revoked_at',null),
  ])
  const ids = new Map<string,string>((pdfs?.data || []).map(row => [row.license_id,row.id]))
  const personal = <Licenses licenses={licenses} pdfs={ids} />
  if (error || pdfs?.error) return <>{personal}
    <p className="notice" role="alert">No se pudieron consultar los documentos.</p></>
  if (!data.length && !start) return personal
  return <>{personal}<section className="panel form-panel spaced stack">
    <h2>Certificados y documentos revocados</h2>
    {!data.length && <p>No hay documentos en esta página.</p>}
    {data.slice(0,size).map(row => {
      const license = row.kind === 'license'
      const expired = row.expires < today
      const linked = Array.isArray(row.licenses) ? row.licenses[0] : row.licenses
      const scheduled = license && linked?.starts > today
      return <article key={row.id} className="issued-record">
        <div className="section-top">
          <strong>{license ? 'Licencia' : 'Certificado'} · {row.holder} · {row.level_name}</strong>
          <span className={'tag '+(row.revoked_at ? 'red' : expired ? 'neutral' : scheduled ? 'mustard' : 'success')}>
            {row.revoked_at ? (license ? 'Revocada' : 'Revocado') : expired ? (license ? 'Vencida' : 'Vencido') : scheduled ? 'Programada' : 'Vigente'}
          </span>
        </div>
        <p>Emisión · {dateLabel(row.issued)} — Vencimiento · {dateLabel(row.expires)}</p>
        {row.revoked_at ? <p>Revocación · {new Date(row.revoked_at).toLocaleDateString('es-CL',{timeZone:'America/Santiago'})}</p> : <>
          <PdfLinks id={row.id} />
        </>}
      </article>
    })}
    <div className="issued-actions">
      {start>0 && <Link className="inline-link" href={path+'?emisiones='+Math.max(0,start-size)}>Anteriores</Link>}
      {data.length>size && <Link className="inline-link" href={path+'?emisiones='+(start+size)}>Siguientes</Link>}
    </div>
  </section></>
}
