import { issueDocument, revokeDocument } from '../app/issuance'
import { requireAccount } from '../lib/db'
import { dateLabel, licenseValidity, type License } from '../lib/demo'
import type { Member } from './admin'
import { SaveButton } from './submit'
import Link from './portal-link'

type Props = {
  members?: Member[]
  licenses?: (License & { instructor_id:string })[]
  offset?: string
}

function PdfLinks({ id }: { id: string }) {
  const href = '/portal/emisiones/' + id
  return <div className="issued-actions">
    <a className="inline-link" href={href} target="_blank" rel="noopener">Ver PDF</a>
    <a className="inline-link" href={href+'?descargar'} download>Descargar PDF</a>
  </div>
}

export async function IssuedDocuments({ members, licenses=[], offset }: Props) {
  const admin = members !== undefined
  const { db, user } = await requireAccount(admin)
  const start = /^\d{1,6}$/.test(offset || '') ? Number(offset) : 0
  const size = 20
  const path = admin ? '/portal/admin/licencias' : '/portal/licencias'
  const query = db.from('issued_documents').select('id,kind,holder,level_name,issued,expires,revoked_at')
  if (!admin) query.eq('instructor_id',user.id)
  // Active PDFs remain accessible even when their history entry is on another page.
  const now = new Date()
  const today = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Santiago' }).format(now)
  const current = db.from('issued_documents').select('id,license_id')
    .eq('kind','license').is('revoked_at',null).gte('expires',today)
  if (!admin) current.eq('instructor_id',user.id)
  const [{ data, error }, pdfs] = await Promise.all([
    query.order('created_at',{ascending:false}).order('id').range(start,start+size),
    current,
  ])
  if (error) return error.code === 'PGRST205' || error.code === '42P01' ? null :
    <p className="notice" role="alert">No se pudo cargar el historial de documentos.</p>
  const holders = (members || []).filter(m => m.status === 'active')
  const active = holders.filter(m => m.role === 'instructor')
  const names = new Map(holders.map(m => [m.id,m.name]))
  const issued = new Map((pdfs.data || []).map(row => [row.license_id,row.id]))
  const valid = licenses.filter(l => licenseValidity(l,now) && (admin ? names.has(l.instructor_id) : l.instructor_id === user.id))
  const available = valid.filter(l => !issued.has(l.id))
  return <section className="panel form-panel spaced stack">
    <h2>Certificados y licencias</h2>
    {pdfs.error && <p className="notice" role="alert">No se pudieron consultar los PDF de las licencias vigentes.</p>}
    {valid.map(l => {
      const id = issued.get(l.id)
      return id ? <div className="issued-record" key={l.id}>
        <strong>{admin && names.get(l.instructor_id)+' · '}{l.type} · vigente hasta {dateLabel(l.expires)}</strong>
        <PdfLinks id={id} />
      </div> : null
    })}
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
      <details><summary>Emitir licencia</summary>
        {pdfs.error ? <p>Recarga la página para verificar las emisiones.</p> : available.length ? <form className="stack" action={issueDocument}>
          <input type="hidden" name="kind" value="license" />
          <label>Licencia vigente<select name="license" defaultValue="" required><option value="">Selecciona</option>
            {available.map(l => <option key={l.id} value={[l.id,l.instructor_id,l.starts,l.expires].join('|')}>{names.get(l.instructor_id)} · {l.type} · vence {dateLabel(l.expires)} · {l.id.slice(0,8)}</option>)}
          </select></label>
          <label className="check"><input type="checkbox" name="confirm" required />Confirmo el instructor y la vigencia de la licencia.</label>
          <SaveButton>Emitir licencia PDF</SaveButton>
        </form> : <p>{valid.length ? 'Las licencias vigentes ya tienen PDF. Puedes verlos o descargarlos arriba.' : 'No hay licencias habilitadas dentro de su período de vigencia con un titular activo.'}</p>}
      </details>
      <small>Si cambias el titular, tipo o fechas, o desactivas una licencia, su PDF quedará revocado.</small>
    </div>}
    <strong>Historial de emisión</strong>
    {!data.length && <p>No hay documentos en esta página.</p>}
    {data.slice(0,size).map(row => {
      const license = row.kind === 'license'
      const expired = row.expires < today
      return <article key={row.id} className="issued-record">
        <div className="section-top">
          <strong>{license ? 'Licencia' : 'Certificado'} · {row.holder} · {row.level_name}</strong>
          <span className={'tag '+(row.revoked_at ? 'red' : expired ? 'neutral' : 'success')}>
            {row.revoked_at ? (license ? 'Revocada' : 'Revocado') : expired ? (license ? 'Vencida' : 'Vencido') : 'Vigente'}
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
  </section>
}
