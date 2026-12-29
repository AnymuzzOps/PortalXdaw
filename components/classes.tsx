import { DrawerAction } from './drawer'
import { ClassLocation } from './class-location'
import Form from 'next/form'
import { z } from 'zod'
import { authorizeClasses, changeClass, saveClass } from '../app/classes'
import type { requireAccount } from '../lib/db'
import { Heading } from './shell'
import { QueryError } from './query-error'
import { SaveButton } from './submit'
import Link from './portal-link'

type Teacher = {
  id: string; revision: string; name: string; username: string; status: string
  can_publish_classes: boolean; publication: string; must_change_password: boolean
}
type Occurrence = {
  id: string; revision: string; instructor_id: string; series_id: string | null
  latitude?: number | null; longitude?: number | null
  title: string; description: string; modality: string; location: string; class_date: string
  start_time: string; duration_minutes: number; capacity: number; reserved_seats: number
  price_clp: number | null; listed: boolean; cancelled: boolean
}
const path = '/portal/clases'
const dateKey = (date: Date) => date.toISOString().slice(0,10)
const canPublish = (teacher?: Teacher) => teacher?.status === 'active' && teacher.publication === 'published'
  && teacher.can_publish_classes && !teacher.must_change_password

function Identity({ row }: { row: { id: string; revision: string } }) {
  return <><input type="hidden" name="id" value={row.id} /><input type="hidden" name="revision" value={row.revision} /></>
}

function Editor({ row, teachers, selected, date }: {
  row?: Occurrence; teachers?: Teacher[]; selected?: string; date: string
}) {
  return <form action={saveClass} className="fields">
    {selected && <input type="hidden" name="filter" value={selected} />}
    {row ? <Identity row={row} /> : teachers && <label className="wide">Instructor
      <select name="instructor_id" defaultValue={selected || ''} required>
        <option value="">Selecciona un instructor activo</option>
        {teachers.filter(t => t.status === 'active').map(t => <option key={t.id} value={t.id}>{t.name} · {t.username}</option>)}
      </select></label>}
    <label>Nombre de la clase<input name="title" required minLength={2} maxLength={120} defaultValue={row?.title} /></label>
    <ClassLocation initial={row && { modality: row.modality, location: row.location,
      ...('latitude' in row ? { latitude: row.latitude, longitude: row.longitude } : {}) }} />
    <label className="wide">Descripción pública<textarea name="description" maxLength={1200} defaultValue={row?.description} /></label>
    <label>Fecha<input type="date" name="class_date" required min="2000-01-01" max="2100-12-31" defaultValue={row?.class_date ?? date} /></label>
    <label>Hora de inicio · Santiago<input type="time" name="start_time" required defaultValue={row?.start_time.slice(0,5)} /></label>
    <label>Duración en minutos<input name="duration_minutes" type="number" required min="1" max="1440" defaultValue={row?.duration_minutes} /></label>
    <label>Cupos<input name="capacity" type="number" required min={row?.reserved_seats || 1} max="10000" defaultValue={row?.capacity} /></label>
    <label>Precio opcional en CLP<input name="price_clp" type="number" min="0" max="999999999" defaultValue={row?.price_clp ?? ''} /></label>
    {!row && <label>Recurrencia<select name="count" defaultValue="1">
      <option value="1">Clase única</option>{Array.from({ length: 51 }, (_, i) =>
        <option key={i} value={i+2}>Cada semana · {i+2} clases</option>)}
    </select></label>}
    <label className="check wide"><input type="checkbox" name="listed" defaultChecked={row?.listed} /> Publicar si el instructor tiene autorización y perfil aprobado</label>
    <small className="wide">Las fechas de una serie se editan, cancelan o eliminan por separado.</small>
    <SaveButton>{row ? 'Guardar cambios' : 'Crear clase'}</SaveButton>
  </form>
}

function Calendar({ month, day, counts, href }: {
  month: string; day: string; counts: Map<string,number>; href: (month: string, day?: string) => string
}) {
  const first = new Date(month + '-01T00:00:00Z')
  const shift = (delta: number) => new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+delta,1))
  const length = new Date(shift(1).getTime()-1).getUTCDate()
  const label = first.toLocaleDateString('es-CL',{ month:'long', year:'numeric', timeZone:'UTC' })
  return <section className="panel form-panel">
    <div className="section-top">
      {month > '2000-01' && <Link className="button secondary" aria-label="Mes anterior" href={href(dateKey(shift(-1)).slice(0,7))}>‹</Link>}
      <h2>{label}</h2>
      {month < '2100-12' && <Link className="button secondary" aria-label="Mes siguiente" href={href(dateKey(shift(1)).slice(0,7))}>›</Link>}
    </div>
    <div className="class-calendar">
      {['L','M','X','J','V','S','D'].map(d => <small key={d}>{d}</small>)}
      {Array.from({ length }, (_, i) => {
        const key = month + '-' + String(i+1).padStart(2,'0')
        const total = counts.get(key) || 0
        return <Link key={key} prefetch={false} href={href(month,key)} aria-current={day === key ? 'date' : undefined}
          aria-label={i+1 + ' de ' + label + ', ' + total + ' clases programadas'}
          style={i === 0 ? { gridColumnStart: (first.getUTCDay()+6)%7+1 } : undefined}>
          {i+1}{total > 0 && <strong>{total}</strong>}
        </Link>
      })}
    </div>
    <p>Selecciona un día para ver sus clases. El número naranja indica las programadas.</p>
    {day && <Link className="inline-link" href={href(month)}>Ver todo el mes</Link>}
  </section>
}

export async function Classes({ session, param }: {
  session: Awaited<ReturnType<typeof requireAccount>>; param: (key: string) => string
}) {
  const { db, profile, user } = session
  const admin = profile.role === 'admin'
  const localNow = new Date().toLocaleString('sv-SE',{ timeZone:'America/Santiago' }).replace(' ','T')
  const today = localNow.slice(0,10)
  const month = /^(20\d\d|2100)-(0[1-9]|1[0-2])$/.test(param('mes')) ? param('mes') : today.slice(0,7)
  const day = z.iso.date().safeParse(param('dia')).success && param('dia').startsWith(month) ? param('dia') : ''
  const selected = admin && z.uuid().safeParse(param('instructor')).success ? param('instructor') : ''
  const owner = admin ? selected : user.id
  const start = /^\d{1,7}$/.test(param('desde')) ? Number(param('desde')) : 0
  const size = 30
  const href = (mes: string, dia = '', desde = 0) => path + '?' + new URLSearchParams({
    mes, ...(dia && { dia }), ...(selected && { instructor: selected }), ...(desde && { desde: String(desde) }),
  })
  const end = new Date(month + '-01T00:00:00Z')
  end.setUTCMonth(end.getUTCMonth()+1)
  const query = db.from('classes').select('*').gte('class_date',month+'-01').lt('class_date',dateKey(end))
  if (day) query.eq('class_date',day)
  if (owner) query.eq('instructor_id',owner)
  const [list, days, people] = await Promise.all([
    query.order('class_date').order('start_time').order('id').range(start,start+size),
    db.rpc('class_days',{ month_start: month+'-01', owner_id: owner || null }),
    admin ? db.from('profiles').select('id,revision,name,username,status,publication,can_publish_classes,must_change_password')
      .eq('role','instructor').order('name') : null,
  ])
  if (list.error || days.error || people?.error) return <QueryError />
  const rows: Occurrence[] = list.data
  const teachers: Teacher[] = people?.data ?? [profile]
  const teacher = teachers.find(t => t.id === owner)
  const counts = new Map<string,number>(days.data.map((d: { day: string; total: number }) => [d.day,d.total]))
  const date = day || (today.startsWith(month) ? today : month+'-01')
  return <>
    <Heading title="Mis clases" description="Organiza las fechas, los horarios y los cupos. Hora de Santiago de Chile." />
    {admin && <Form action={path} className="section-top">
      <input type="hidden" name="mes" value={month} />
      <label>Supervisar instructor<select name="instructor" defaultValue={selected}>
        <option value="">Todos los instructores</option>
        {teachers.map(t => <option key={t.id} value={t.id}>{t.name} · {t.username}</option>)}
      </select></label>
      <button className="button secondary">Consultar</button>
    </Form>}
    {admin && !teacher && <p className="notice">Selecciona un instructor y pulsa Consultar para gestionar su autorización de publicación.</p>}
    {admin && teacher && <div className="section-top">
      <span>Publicación de {teacher.name} · {teacher.can_publish_classes ? 'Autorizada' : 'Sin autorización'}</span>
      <DrawerAction key={teacher.revision} label="Gestionar publicación" context={teacher.name}>
      <form action={authorizeClasses} className="stack"><Identity row={teacher} />
        <input type="hidden" name="month" value={month} />
        <label className="check"><input type="checkbox" name="allow" defaultChecked={teacher.can_publish_classes} /> Autorizar publicación de clases</label>
        <label className="check"><input type="checkbox" name="confirm" required /> Confirmar cambio de autorización</label>
        <SaveButton>Guardar autorización</SaveButton>
      </form>
    </DrawerAction></div>}
    {teacher && !canPublish(teacher) && <p className="notice">Las clases se mantienen privadas hasta que la cuenta esté activa, tenga perfil publicado, contraseña personal y autorización para publicar clases.</p>}
    <div className="section-top"><DrawerAction create wide label="Crear clase" key={date+selected+param('mensaje')}>
      <Editor date={date} teachers={admin ? teachers : undefined} selected={selected} />
    </DrawerAction></div>
    <div className="class-planner">
      <Calendar month={month} day={day} href={href} counts={counts} />
      <section className="stack">
        <h2>{day ? 'Clases del ' + day.split('-').reverse().join('/') : 'Clases del mes'}</h2>
        {!rows.length && <p className="panel empty">No hay clases en esta selección.</p>}
        {rows.slice(0,size).map(row => {
          const instructor = teachers.find(t => t.id === row.instructor_id)
          const past = row.class_date+'T'+row.start_time <= localNow
          const visible = row.listed && canPublish(instructor) && !past
          return <article key={row.revision} className="panel form-panel">
            <div className="section-top"><strong>{row.class_date.split('-').reverse().join('/')} · {row.start_time.slice(0,5)}</strong>
              <span className={'tag ' + (visible && !row.cancelled ? 'turquoise' : 'mustard')}>{row.cancelled ? 'Cancelada' : past ? 'Pasada' : visible ? 'Pública' : 'Privada'}</span>
            </div>
            <h2>{row.title}</h2>
            {admin && <p>{instructor?.name}</p>}
            <p>{row.modality} · {row.duration_minutes} min {row.series_id && '· Serie semanal'}</p>
            {row.location && <p>{row.location}</p>}
            <p>{row.capacity-row.reserved_seats} de {row.capacity} cupos disponibles {row.price_clp !== null && '· ' + row.price_clp.toLocaleString('es-CL',{ style:'currency', currency:'CLP' })}</p>
            {row.description && <p>{row.description}</p>}
            {profile.reservations_enabled && <Link className="inline-link" href={'/portal/reservas?clase=' + row.id}>Ver reservas</Link>}
            <div className="class-actions">
            {!row.cancelled && <DrawerAction wide label="Editar clase" context={row.title}><Editor row={row} date={date} selected={selected} /></DrawerAction>}
            <DrawerAction danger label={row.cancelled ? 'Eliminar' : 'Cancelar o eliminar'} context={row.title+' · '+row.class_date.split('-').reverse().join('/')+' · '+row.start_time.slice(0,5)}>
              <form action={changeClass} className="stack"><Identity row={row} />
                <input type="hidden" name="month" value={month} />
                {selected && <input type="hidden" name="filter" value={selected} />}
                {profile.reservations_enabled && <small>Cancelar la clase cancela todas sus reservas. Al eliminar la clase se elimina también su historial de reservas canceladas.</small>}
                <label>Acción<select name="operation">{!row.cancelled && <option value="cancel">Cancelar esta fecha</option>}<option value="delete">Eliminar definitivamente</option></select></label>
                <label className="check"><input type="checkbox" name="confirm" required /> Confirmo la acción sobre esta fecha</label>
                <SaveButton secondary>Confirmar</SaveButton>
              </form>
            </DrawerAction>
            </div>
          </article>
        })}
        <div className="section-top">
          {start > 0 && <Link className="inline-link" href={href(month,day,Math.max(0,start-size))}>Anteriores</Link>}
          {rows.length > size && <Link className="inline-link" href={href(month,day,start+size)}>Siguientes</Link>}
        </div>
      </section>
    </div>
  </>
}
