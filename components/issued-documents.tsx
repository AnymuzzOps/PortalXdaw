import { issueDocument, revokeDocument } from '../app/issuance'
import { requireAccount } from '../lib/db'
import { dateLabel, type License } from '../lib/demo'
import { Licenses } from './portal'
import type { Member } from './admin'
import { SaveButton } from './submit'
import Link from './portal-link'
import { PdfLinks } from './pdf-links'

type Props = {
  members?: Member[]
  licenses?: (License & { instructor_id:string })[]
  offset?: string
}

export async function IssuedDocuments({ members, licenses=[], offset }: Props) {
  const admin = members !== undefined
  const { db, user } = await requireAccount(admin)
  const start = /^\d{1,6}$/.test(offset || '') ? Number(offset) : 0
  const size = 20
  const path = admin ? '/portal/admin/licencias' : '/portal/licencias'
  const today = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Santiago' }).format(new Date())
  const query = db.from('issued_documents').select('id,kind,holder,level_name,issued,expires,revoked_at,licenses(starts)')
  // Only prior versions and certificates belong in the personal history.
  if (!admin) query.eq('instructor_id',user.id).or('kind.eq.certificate,revoked_at.not.is.null')
  const [{ data, error }, pdfs] = await Promise.all([
    query.order('created_at',{ascending:false}).order('id').range(start,start+size),
    admin ? null : db.from('issued_documents').select('id,license_id')
      .eq('instructor_id',user.id).eq('kind','license').is('revoked_at',null),
  ])
  const ids = new Map<string,string>((pdfs?.data || []).map(row => [row.license_id,row.id]))
  const personal = !admin && <Licenses licenses={licenses} pdfs={ids} />
  if (error || pdfs?.error) return <>{personal}
    <p className="notice" role="alert">No se pudieron consultar los documentos.</p></>
  if (!admin && !data.length && !start) return personal
  const active = (members || []).filter(m => m.status === 'active' && m.role === 'instructor')
  return <>{personal}<section className="panel form-panel spaced stack">
    <h2>{admin ? 'Certificados y licencias' : 'Certificados y documentos revocados'}</h2>
    {admin && <div className="stack">
      <p>Emisión del {dateLabel(today)} con el nombre y nivel actuales del instructor.</p>
      <details><summary>Emitir certificado</summary>
        <form className="fields" action={issueDocument}>
          <input type="hidden" name="kind" value="certificate" />
          <label>Instructor<select required name="instructor" defaultValue=""><option value="">Selecciona</option>
            {active.map(m => <option key={m.id} value={m.id}>{m.name} · {m.id.slice(0,8)}</option>)}
          </select></label>
          <label>Vencimiento<input type="date" name="expires" min={today} required /></label>
          <label className="check wide"><input type="checkbox" name="confirm" required />Confirmo la acreditación y los datos del certificado.</label>
          <SaveButton>Emitir certificado PDF</SaveButton>
        </form>
      </details>
    </div>}
    {admin && <strong>Historial de emisión</strong>}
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
          {admin && <details><summary>Revocar {license ? 'licencia' : 'certificado'}</summary>
            <form className="stack" action={revokeDocument}>
              <input type="hidden" name="id" value={row.id} />
              <label className="check"><input type="checkbox" name="confirm" required />
                {license ? 'Confirmo la revocación del documento y la desactivación de esta licencia.' : 'Confirmo la revocación del certificado.'}
              </label>
              <SaveButton secondary>Confirmar revocación</SaveButton>
            </form>
          </details>}
        </>}
      </article>
    })}
    <div className="issued-actions">
      {start>0 && <Link className="inline-link" href={path+'?emisiones='+Math.max(0,start-size)}>Anteriores</Link>}
      {data.length>size && <Link className="inline-link" href={path+'?emisiones='+(start+size)}>Siguientes</Link>}
    </div>
  </section></>
}
