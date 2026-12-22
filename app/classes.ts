'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireAccount } from '../lib/db'

const path = '/portal/clases'
function finish(message: string, month = '', filter?: unknown): never {
  const instructor = z.uuid().safeParse(filter)
  revalidatePath(path)
  redirect(path + '?' + new URLSearchParams({ mensaje: message, mes: month, ...(instructor.success && { instructor: instructor.data }) }))
}

const target = z.object({ id: z.uuid(), revision: z.uuid() })
const integer = (max: number) => z.coerce.number().int().min(1).max(max)
const fields = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1200),
  modality: z.enum(['presencial','online']),
  location: z.string().trim().max(200),
  class_date: z.iso.date().refine(d => d >= '2000-01-01' && d <= '2100-12-31'),
  start_time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  duration_minutes: integer(1440), capacity: integer(10000),
  price_clp: z.union([z.literal('').transform(() => null), z.coerce.number().int().min(0).max(999999999)]),
}).refine(row => row.modality === 'online' || !!row.location)

export async function saveClass(form: FormData) {
  const { db, profile, user } = await requireAccount()
  const raw = Object.fromEntries(form)
  const parsed = fields.safeParse(raw)
  if (!parsed.success) finish('Revisa los campos. Las clases presenciales requieren ubicación.')
  const point = parsed.data.modality === 'presencial' && (raw.latitude || raw.longitude)
  // Omit new columns on legacy installations unless a point was explicitly entered.
  let coordinates: { latitude?: number | null; longitude?: number | null } =
    raw.map_fields === '1' ? { latitude: null, longitude: null } : {}
  if (point) {
    const decimal = z.string().trim().regex(/^[+-]?(?:\d+\.?\d*|\.\d+)$/).transform(Number)
    const pair = z.object({
      latitude: decimal.pipe(z.number().min(-90).max(90)),
      longitude: decimal.pipe(z.number().min(-180).max(180)),
    }).safeParse(raw)
    if (!pair.success || raw.verified !== 'on') finish('Revisa y verifica ambas coordenadas en OpenStreetMap.')
    coordinates = pair.data
  }
  const entry = { ...parsed.data, ...coordinates, listed: raw.listed === 'on' }
  const month = entry.class_date.slice(0, 7)
  const classes = db.from('classes')
  const write = async () => {
    if (form.has('id')) {
      const key = target.safeParse(raw)
      if (!key.success) finish('Clase inválida.', month)
      return classes.update(entry).match(key.data).select('id').single()
    }
    const owner = z.uuid().safeParse(profile.role === 'admin' ? raw.instructor_id : user.id)
    const count = integer(52).safeParse(raw.count)
    if (!owner.success || !count.success) finish('Revisa el instructor y el número de clases.', month)
    const series_id = count.data > 1 ? randomUUID() : null
    const start = Date.parse(entry.class_date)
    const rows = Array.from({ length: count.data }, (_, i) => ({
      ...entry, series_id, instructor_id: owner.data,
      class_date: new Date(start + i * 7 * 86400000).toISOString().slice(0,10),
    }))
    return classes.insert(rows)
  }
  const { error } = await write()
  if (point && error?.code === 'PGRST204') finish('El mapa requiere la migración 010. Puedes guardar sin coordenadas.', month)
  if (error) finish(error.code === '23505' ? 'El instructor ya tiene una clase a esa hora. No se guardaron cambios.'
    : 'No se pudo guardar. Revisa el horario, los cupos y los permisos, o recarga si hubo otros cambios.', month, raw.filter)
  finish(form.has('id') ? 'Clase actualizada.' : 'Programación guardada.', month, raw.filter)
}

export async function changeClass(form: FormData) {
  const { db } = await requireAccount()
  const input = target.extend({
    operation: z.enum(['cancel','delete']), confirm: z.literal('on'), month: z.string().regex(/^\d{4}-\d{2}$/),
  }).safeParse(Object.fromEntries(form))
  if (!input.success) finish('Confirma la operación.')
  const { operation, month, id, revision } = input.data
  const query = operation === 'cancel' ? db.from('classes').update({ cancelled: true, listed: false }) : db.from('classes').delete()
  const { error } = await query.match({ id, revision }).select('id').single()
  if (error) finish('No se pudo completar la operación. Revisa si la clase cambió o tiene reservas pendientes o confirmadas.', month)
  finish(operation === 'cancel' ? 'Clase cancelada.' : 'Clase eliminada.', month, form.get('filter'))
}

export async function authorizeClasses(form: FormData) {
  const { db } = await requireAccount(true)
  const key = target.safeParse(Object.fromEntries(form))
  if (!key.success || form.get('confirm') !== 'on') finish('Confirma el cambio de autorización.')
  const { error } = await db.from('profiles').update({ can_publish_classes: form.has('allow') })
    .match(key.data).eq('role','instructor').select('id').single()
  const month = z.string().regex(/^\d{4}-\d{2}$/).safeParse(form.get('month'))
  finish(error ? 'No se pudo cambiar la autorización. Recarga e inténtalo de nuevo.' : 'Autorización actualizada.',
    month.data, key.data.id)
}
