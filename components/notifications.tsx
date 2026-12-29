import { TestMail } from './test-mail'
import { mailConfig, mailTitles } from '../lib/notifications'
import { requireAccount } from '../lib/db'
import Link from './portal-link'

const statuses = {
  pending:'En cola', sending:'Enviando', sent:'Aceptado por SMTP',
  failed:'Error', skipped:'Omitido', uncertain:'Por verificar',
}
const formatter = new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',dateStyle:'short',timeStyle:'short'})

export async function Notifications({filter,page}:{filter:string; page?:string}) {
  const {db} = await requireAccount(true)
  const {ready,enabled,smtpReady} = mailConfig()
  const offset = page && /^\d{1,7}$/.test(page) ? Number(page) : 0
  const path = '/portal/admin/notificaciones'
  const href = (start:number)=>path+'?'+new URLSearchParams({filtro:filter,vista:String(start)})
  const query = db.from('notification_outbox').select('id,kind,source_id,created_at,status,error,sent_at')
    .order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+25)
  if (Object.hasOwn(statuses,filter)) query.eq('status',filter)
  const {data} = await query
  return <div className="stack">
    <div className="notice section-top">
      <div><strong>SMTP · {smtpReady?'Configurado':'Pendiente de configuración'}</strong>
        <p>notificaciones@xdaw.cl · STARTTLS</p>
        <small>Envíos automáticos · {!ready?'Pendiente de configuración':enabled?'Habilitados':'Desactivados'}</small>
      </div>
      <TestMail ready={smtpReady && !!data} />
    </div>
    <form className="filters panel" action={path}>
      <label>Estado de envío<select name="filtro" defaultValue={filter}>
        <option value="">Todos</option>
        {Object.entries(statuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}
      </select></label>
      <button className="button secondary">Filtrar</button>
    </form>
    {!data ? <p className="notice" role="alert">No se pudo consultar el historial. Verifica la migración 015 de Supabase.</p> :
      !data.length ? <p className="panel empty">Sin notificaciones para mostrar.</p> :
      <div className="panel table-wrap"><table><thead><tr><th>Fecha en Chile</th><th>Notificación y referencia</th><th>Estado</th></tr></thead>
        <tbody>{data.slice(0,25).map(row=><tr key={row.id}>
          <td>{formatter.format(new Date(row.created_at))}</td>
          <th scope="row">{mailTitles[row.kind as keyof typeof mailTitles]}<small>{row.source_id}</small></th>
          <td><span className={'tag '+(row.status==='sent'?'success':row.error?'mustard':'neutral')}>{statuses[row.status as keyof typeof statuses]}</span>
            {row.error && <small>{row.error}</small>}
            <small>Envío · {row.id}</small>
            {row.sent_at && <small>{formatter.format(new Date(row.sent_at))}</small>}</td>
        </tr>)}</tbody>
      </table></div>}
    <nav className="section-top" aria-label="Historial de notificaciones">
      {offset>0 && <Link className="button secondary" href={href(Math.max(0,offset-25))}>Anterior</Link>}
      {data && data.length>25 && <Link className="button secondary" href={href(offset+25)}>Siguiente</Link>}
    </nav>
  </div>
}
