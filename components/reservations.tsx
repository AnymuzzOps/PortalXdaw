import Form from 'next/form'
import { z } from 'zod'
import { manageReservation } from '../app/reservations'
import type { requireAccount } from '../lib/db'
import { Heading } from './shell'
import { QueryError } from './query-error'
import { SaveButton } from './submit'
import Link from './portal-link'

const labels = { pending: 'Pendiente', confirmed: 'Confirmada', cancelled: 'Cancelada' }
type Booking = {
  code: string; guest_name: string; email: string; participants: number; status: keyof typeof labels
  classes: { title: string; class_date: string; start_time: string; capacity: number
    reserved_seats: number; profiles: { name: string } | null }
}

export async function Reservations({ session, param }: {
  session: Awaited<ReturnType<typeof requireAccount>>; param: (key: string) => string
}) {
  const { db, profile } = session
  const filter = Object.hasOwn(labels,param('estado')) ? param('estado') : ''
  const occurrence = z.uuid().safeParse(param('clase')).data
  const start = /^\d{1,7}$/.test(param('desde')) ? Number(param('desde')) : 0
  const size = 24
  const path = '/portal/reservas'
  const href = (offset: number) => path + '?' + new URLSearchParams({
    estado: filter, desde: String(offset), ...(occurrence && { clase: occurrence }),
  })
  const query = db.from('reservations').select(
    'code,guest_name,email,participants,status,classes!inner(title,class_date,start_time,capacity,reserved_seats,profiles(name))'
  )
  if (filter) query.eq('status',filter)
  if (occurrence) query.eq('class_id',occurrence)
  const result = await query.order('created_at',{ ascending: false }).order('code')
    .range(start,start+size).overrideTypes<Booking[], { merge: false }>()
  if (result.error) return <QueryError />
  const rows = result.data
  return <>
    <Heading title="Reservas" description="Las solicitudes pendientes no descuentan cupos. Al confirmar se vuelve a comprobar la disponibilidad." />
    <Form action={path} className="section-top">
      {occurrence && <input type="hidden" name="clase" value={occurrence} />}
      <label>Estado<select name="estado" defaultValue={filter}>
        <option value="">Todos los estados</option>
        {Object.entries(labels).map(([key,text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <button className="button secondary">Filtrar</button>
      {occurrence && <Link className="inline-link" href={path}>Ver todas las clases</Link>}
    </Form>
    {!rows.length && <p className="panel empty">No hay reservas en esta selección.</p>}
    <div className="library-grid">
      {rows.slice(0,size).map(row => {
        const slot = row.classes
        const free = slot.capacity - slot.reserved_seats
        const canConfirm = row.status === 'pending' && row.participants <= free
        return <article className="panel form-panel" key={row.code + row.status} style={{ overflowWrap: 'anywhere' }}>
          <div className="section-top">
            <span className={'tag ' + (row.status === 'confirmed' ? 'cyan' : row.status === 'pending' ? 'orange' : '')}>{labels[row.status]}</span>
            <strong>{slot.class_date.split('-').reverse().join('/')} · {slot.start_time.slice(0,5)}</strong>
          </div>
          <h2>{slot.title}</h2>
          {profile.role === 'admin' && <p>Instructor · {slot.profiles?.name}</p>}
          <p>{row.participants} {row.participants === 1 ? 'participante' : 'participantes'} · {free} cupos libres</p>
          <p><strong>{row.guest_name}</strong><br />{row.email}</p>
          <small>Código · {row.code}</small>
          {row.status !== 'cancelled' && <details className="spaced"><summary>Gestionar reserva</summary>
            <form className="stack spaced" action={manageReservation}>
              <input type="hidden" name="booking" value={row.code} />
              <input type="hidden" name="expected" value={row.status} />
              <input type="hidden" name="estado" value={filter} />
              {occurrence && <input type="hidden" name="clase" value={occurrence} />}
              {row.status === 'pending' && !canConfirm && <small>Cupos insuficientes para confirmar.</small>}
              <label>Acción<select name="decision" required defaultValue="">
                <option value="" disabled>Elige una acción</option>
                {canConfirm && <option value="confirmed">Confirmar reserva</option>}
                <option value="cancelled">Cancelar reserva</option>
              </select></label>
              <label className="check"><input type="checkbox" required name="confirm" /> Confirmo esta acción</label>
              <SaveButton>Guardar</SaveButton>
            </form>
          </details>}
        </article>
      })}
    </div>
    <div className="section-top spaced">
      {start > 0 && <Link className="inline-link" href={href(Math.max(0,start-size))}>Anteriores</Link>}
      {rows.length > size && <Link className="inline-link" href={href(start+size)}>Siguientes</Link>}
    </div>
  </>
}
