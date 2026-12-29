import { NotificationSwitch } from './notification-switch'
import { TestMail } from './test-mail'
import { mailConfig, mailTitles } from '../lib/notifications'
import { requireAccount } from '../lib/db'
import Link from './portal-link'

const statuses = {
  pending:'En cola', sending:'Enviando', sent:'Aceptado por SMTP',
  failed:'Error', skipped:'Omitido', uncertain:'Por verificar',
}
const formatter = new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',dateStyle:'short',timeStyle:'short'})

const types = [
  ['welcome',mailTitles.welcome,'Al registrar un instructor pendiente de activación.'],
  ['activation',mailTitles.activation,'Al activar la cuenta de un instructor.'],
  ['license',mailTitles.license,'Al asignar o habilitar una licencia.'],
  ['renewal',mailTitles.renewal,'Al ampliar la fecha de vencimiento.'],
  ['reminder_30','Aviso a 30 días','Cuando faltan 30 días para el vencimiento.'],
  ['reminder_15','Aviso a 15 días','Cuando faltan 15 días para el vencimiento.'],
  ['reminder_7','Aviso a 7 días','Una semana antes de vencer la licencia.'],
  ['expired',mailTitles.expired,'El día siguiente al último día de vigencia.'],
  ['certificate',mailTitles.certificate,'Al emitir un certificado para el instructor.'],
  ['charge',mailTitles.charge,'Al crear un cobro en el entorno de prueba.'],
  ['paid',mailTitles.paid,'Cuando el servidor verifica el pago de prueba.'],
  ['confirmed',mailTitles.confirmed,'Al confirmar la reserva, al correo de quien reservó.'],
  ['cancelled',mailTitles.cancelled,'Al cancelar una reserva o su clase, al correo de quien reservó.'],
]

export async function Notifications({filter,page}:{filter:string; page?:string}) {
  const {db} = await requireAccount(true)
  const {ready,enabled,smtpReady} = mailConfig()
  const offset = page && /^\d{1,7}$/.test(page) ? Number(page) : 0
  const path = '/portal/admin/notificaciones'
  const href = (start:number)=>path+'?'+new URLSearchParams({filtro:filter,vista:String(start)})
  const settings = page==='configuracion'
  const preferences = settings ? (await db.from('notification_preferences').select('kind,enabled')).data : null
  const query = db.from('notification_outbox').select('id,kind,source_id,created_at,status,error,sent_at')
    .order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+25)
  if (Object.hasOwn(statuses,filter)) query.eq('status',filter)
  const data = settings ? [] : (await query).data
  return <div className="stack">
    <div className="notice section-top">
      <div><strong>SMTP · {smtpReady?'Configurado':'Pendiente de configuración'}</strong>
        <p>notificaciones@xdaw.cl · STARTTLS</p>
        <small>Envíos automáticos · {!ready?'Pendiente de configuración':enabled?'Habilitados':'Desactivados'}</small>
      </div>
      <TestMail ready={smtpReady && !!data} />
    </div>
    <nav className="tabs" aria-label="Notificaciones">
      <Link href={path} aria-current={!settings?'page':undefined}>Historial</Link>
      <Link href={path+'?vista=configuracion'} aria-current={settings?'page':undefined}>Configuración</Link>
    </nav>
    {settings ? <>
      <p>Los cambios se guardan al instante y se aplican a todo el portal. La prueba manual es independiente.</p>
      {!enabled && <p className="notice">Los envíos automáticos están desactivados globalmente. Puedes guardar tus preferencias.</p>}
      {preferences?.length===types.length ? types.map(([kind,title,description])=>
        <NotificationSwitch key={kind} kind={kind} title={title} description={description}
          enabled={preferences.some(p=>p.kind===kind && p.enabled)} />) :
        <p role="alert" className="notice">No se pudieron cargar las preferencias. Verifica la migración 016.</p>}
    </> : <>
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
    </>}
  </div>
}
