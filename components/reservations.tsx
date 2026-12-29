import { DrawerAction } from './drawer'
import Form from 'next/form'
import { Clock3, Search } from 'lucide-react'
import { labels, reservationFilters, searchExpression } from '../lib/reservation-filters'
import styles from './reservations.module.css'
import { manageReservation } from '../app/reservations'
import type { requireAccount } from '../lib/db'
import { Heading } from './shell'
import { QueryError } from './query-error'
import { SaveButton } from './submit'
import Link from './portal-link'

const size = 24
type Session = Awaited<ReturnType<typeof requireAccount>>
type ClassOption = {
  id: string; title: string; class_date: string; start_time: string; profiles?: { name: string } | null
}
type Booking = {
  code: string; guest_name: string; email: string; participants: number; status: keyof typeof labels
  classes: { title: string; class_date: string; start_time: string; capacity: number
    reserved_seats: number; profiles: { name: string } | null }
}

// The selector must include older dates beyond Supabase's default row limit.
async function classOptions({ db, profile }: Session) {
  const slots: ClassOption[] = []
  const fields = profile.role === 'admin'
    ? 'id,title,class_date,start_time,profiles(name)' : 'id,title,class_date,start_time'
  const batch = 1000
  while (true) {
    const { data, error } = await db.from('classes').select(fields)
      .order('class_date',{ ascending: false }).order('start_time',{ ascending: false }).order('id')
      .range(slots.length,slots.length+batch-1).overrideTypes<ClassOption[], { merge: false }>()
    if (error) return null
    slots.push(...data)
    if (data.length < batch) return slots
  }
}

export async function Reservations({ session, param }: {
  session: Session; param: (key: string) => string
}) {
  const { db, profile } = session
  const params = reservationFilters(param)
  const filter = params.get('estado') || ''
  const occurrence = params.get('clase') || ''
  const date = params.get('fecha') || ''
  const search = params.get('q') || ''
  const start = Number(params.get('desde'))
  const filtered = Boolean(filter || occurrence || date || search)
  const path = '/portal/reservas'
  const href = (offset: number) => {
    const next = new URLSearchParams(params)
    next.set('desde',String(offset))
    return path + '?' + next
  }
  const query = db.from('reservations').select(
    'code,guest_name,email,participants,status,classes!inner(title,class_date,start_time,capacity,reserved_seats,profiles(name))'
  )
  if (filter) query.eq('status',filter)
  if (occurrence) query.eq('class_id',occurrence)
  if (date) query.eq('classes.class_date', date)
  if (search) query.or(searchExpression(search))
  const [result, options] = await Promise.all([
    query.order('created_at',{ ascending: false }).order('code')
      .range(start,start+size).overrideTypes<Booking[], { merge: false }>(),
    classOptions(session),
  ])
  if (result.error || !options) return <QueryError />
  const rows = result.data
  return <>
    <Heading title="Reservas" description="Las solicitudes pendientes no descuentan cupos. Al confirmar se vuelve a comprobar la disponibilidad." />
    <Form action={path} key={params.toString()} className={'panel form-panel ' + styles.filters}>
      <label>Buscar reserva
        <input type="search" name="q" defaultValue={search} maxLength={254} placeholder="Nombre, correo o código" />
      </label>
      <label>Clase<select name="clase" defaultValue={occurrence}>
        <option value="">Todas las clases</option>
        {occurrence && !options.some(slot => slot.id === occurrence) && <option value={occurrence}>Clase seleccionada</option>}
        {options.map(slot => <option key={slot.id} value={slot.id}>
          {slot.title} · {slot.class_date.split('-').reverse().join('/')} · {slot.start_time.slice(0,5)}{slot.profiles && ' · ' + slot.profiles.name}
        </option>)}
      </select></label>
      <label>Fecha de clase<input type="date" name="fecha" defaultValue={date} /></label>
      <label>Estado<select name="estado" defaultValue={filter}>
        <option value="">Todos los estados</option>
        {Object.entries(labels).map(([key,text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <button className="button secondary"><Search size={16} aria-hidden="true" /> Filtrar</button>
      {filtered && <Link className="inline-link" href={path}>Limpiar filtros</Link>}
    </Form>
    {!rows.length ? <section className="panel empty" role="status">
      <h2>{start ? 'No quedan reservas en esta página' : filtered ? 'Sin coincidencias' : 'Todavía no hay reservas'}</h2>
      <p>{start ? 'Vuelve a la página anterior para ver más reservas.' : filtered
        ? 'Revisa el nombre, el correo o el código y prueba con otros filtros.'
        : 'Las solicitudes de las clases publicadas aparecerán aquí.'}</p>
    </section> : <p className={styles.order}>Más recientes primero</p>}
    <div className={styles.grid}>
      {rows.slice(0,size).map(row => {
        const slot = row.classes
        const free = slot.capacity - slot.reserved_seats
        const canConfirm = row.status === 'pending' && row.participants <= free
        return <article className={'panel form-panel ' + (row.status === 'pending' ? styles.pending : '')} key={row.code + row.status}>
          <div className="section-top">
            <span className={'tag ' + (row.status === 'confirmed' ? 'turquoise' : row.status === 'pending' ? 'mustard' : '')}>
              {row.status === 'pending' && <Clock3 size={14} aria-hidden="true" />}{labels[row.status]}
            </span>
            <strong>{slot.class_date.split('-').reverse().join('/')} · {slot.start_time.slice(0,5)}</strong>
          </div>
          <h2>{slot.title}</h2>
          {profile.role === 'admin' && <p>Instructor · {slot.profiles?.name}</p>}
          <p>{row.participants} {row.participants === 1 ? 'participante' : 'participantes'} · {free} cupos libres</p>
          <p><strong>{row.guest_name}</strong><br />{row.email}</p>
          <small>Código · {row.code}</small>
          {row.status !== 'cancelled' && <div className={styles.manage}><DrawerAction label="Gestionar reserva" context={slot.title+' · '+row.guest_name+' · '+row.code}>
            <form className="stack spaced" action={manageReservation}>
              <input type="hidden" name="booking" value={row.code} />
              <input type="hidden" name="expected" value={row.status} />
              {Array.from(params, ([key, value]) => <input key={key} type="hidden" name={key} value={value} />)}
              {row.status === 'pending' && !canConfirm && <small>Cupos insuficientes para confirmar.</small>}
              <label>Acción<select name="decision" required defaultValue="">
                <option value="" disabled>Elige una acción</option>
                {canConfirm && <option value="confirmed">Confirmar reserva</option>}
                <option value="cancelled">Cancelar reserva</option>
              </select></label>
              <label className="check"><input type="checkbox" required name="confirm" /> Confirmo esta acción</label>
              <SaveButton>Guardar</SaveButton>
            </form>
          </DrawerAction></div>}
        </article>
      })}
    </div>
    <div className="section-top spaced">
      {start > 0 && <Link className="inline-link" href={href(Math.max(0,start-size))}>Anteriores</Link>}
      {rows.length > size && <Link className="inline-link" href={href(start+size)}>Siguientes</Link>}
    </div>
  </>
}
