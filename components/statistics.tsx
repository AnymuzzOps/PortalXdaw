import { ArrowUpRight, CalendarDays, CircleCheck, Ticket, Users, type LucideIcon } from 'lucide-react'
import { z } from 'zod'
import type { requireAccount } from '../lib/db'
import { Heading } from './shell'
import Link from './portal-link'
import { QueryError } from './query-error'
import styles from './statistics.module.css'

const count = z.number().int().nonnegative()
const summary = z.object({
  scheduled: count, capacity: count, occupied: count,
  pending: count, confirmed: count, cancelled: count,
  active_instructors: count.nullable(),
  next_class: z.object({
    title: z.string(), date: z.iso.date(), time: z.string(), minutes: count,
    modality: z.enum(['presencial','online']), instructor: z.string().nullable(),
  }).nullable(),
})
const number = new Intl.NumberFormat('es-CL')
const date = new Intl.DateTimeFormat('es-CL', { timeZone: 'UTC', dateStyle: 'full' })

function Metric({ label, value, icon: Icon, tone }: {
  label: string; value: number; icon: LucideIcon; tone: string
}) {
  return <div className={'panel form-panel ' + styles.metric}>
    <span className={'iconbox ' + tone}><Icon size={21} aria-hidden="true" /></span>
    <strong>{number.format(value)}</strong>
    <p>{label}</p>
  </div>
}

export async function Statistics({ session }: { session: Awaited<ReturnType<typeof requireAccount>> }) {
  const { data, error } = await session.db.rpc('portal_statistics')
  if (error?.code === 'PGRST202') return <section className="panel form-panel">
    <h1>Estadísticas</h1><p role="status">La sección está pendiente de activación.</p>
  </section>
  const result = summary.safeParse(data)
  if (error || !result.success) return <QueryError />
  const stats = result.data
  const admin = session.profile.role === 'admin'
  const next = stats.next_class
  const ratio = stats.capacity ? stats.occupied / stats.capacity : 0
  const percent = ratio.toLocaleString('es-CL', { style: 'percent', maximumFractionDigits: 1 })
  const total = stats.pending + stats.confirmed + stats.cancelled
  const states = [
    ['Pendientes', stats.pending, 'mustard'],
    ['Confirmadas', stats.confirmed, 'turquoise'],
    ['Canceladas', stats.cancelled, 'red'],
  ] as const
  return <>
    <Heading title="Estadísticas" description={admin ? 'Resumen global de todos los instructores.' : 'Resumen de tus clases y reservas.'} />
    <div className={styles.layout}>
      <section aria-labelledby="agenda-title">
        <div className="section-top"><h2 id="agenda-title">Agenda y cupos</h2>
          <Link className="inline-link" href="/portal/clases">Mis clases <ArrowUpRight size={16} /></Link>
        </div>
        <p>Clases futuras, sin incluir las canceladas.</p>
        <div className={styles.metrics}>
          <Metric label="Clases programadas" value={stats.scheduled} icon={CalendarDays} tone="mustard" />
          <Metric label="Cupos ocupados" value={stats.occupied} icon={CircleCheck} tone="turquoise" />
          <Metric label="Cupos disponibles" value={stats.capacity-stats.occupied} icon={Ticket} tone="red" />
          {admin && stats.active_instructors !== null && <Metric label="Instructores activos" value={stats.active_instructors} icon={Users} tone="mustard" />}
        </div>
      </section>
      <div className={styles.charts}>
        <section className="panel form-panel">
          <h2>Ocupación</h2>
          {stats.capacity ? <div className={styles.occupancy}>
            <div className={styles.ring} style={{ background: 'conic-gradient(var(--mustard) ' + ratio*360 + 'deg, var(--line) 0)' }}>
              <strong>{percent}</strong>
            </div>
            <div><strong>{number.format(stats.occupied)} de {number.format(stats.capacity)} cupos</strong>
              <p>Solo cuentan los participantes con reserva confirmada.</p></div>
          </div> : <p>Sin clases futuras para calcular la ocupación.</p>}
        </section>
        <section className="panel form-panel">
          <div className="section-top"><h2>Reservas</h2>
            <Link className="inline-link" href="/portal/reservas">Ver reservas <ArrowUpRight size={16} /></Link>
          </div>
          {total ? <><p>Historial completo · {number.format(total)} en total</p>
            {states.map(([label, value, color]) => <div className={styles.row} key={label}>
              <div><span>{label}</span><strong>{number.format(value)}</strong></div>
              <div className={styles.track} aria-hidden="true">
                <span style={{ width: value/total*100 + '%', backgroundColor: 'var(--' + color + ')' }} />
              </div>
            </div>)}</> : <p>Aún no hay reservas registradas.</p>}
        </section>
      </div>
      <section className={'panel form-panel ' + styles.next}>
        <span className="tag mustard">Próxima clase</span>
        {next ? <>
          <h2>{next.title}</h2>
          {admin && next.instructor && <p>{next.instructor}</p>}
          <p>{date.format(new Date(next.date))} · {next.time.slice(0,5)} (Santiago) · {next.minutes} min · {next.modality}</p>
          <Link className="inline-link" href={'/portal/clases?mes=' + next.date.slice(0,7) + '&dia=' + next.date}>Ver en calendario <ArrowUpRight size={16} /></Link>
        </> : <p>No hay próximas clases programadas.</p>}
      </section>
    </div>
  </>
}
