import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { headersFor } from '../directorio/directory'

const occurrence = z.object({
  id: z.uuid(), public_id: z.uuid(), instructor_name: z.string(), title: z.string(),
  description: z.string(), modality: z.enum(['presencial','online']), location: z.string(),
  starts_at: z.iso.datetime({ offset: true }), duration_minutes: z.number().int().positive(),
  capacity: z.number().int().positive(), available: z.number().int().nonnegative(),
  price_clp: z.number().int().nonnegative().nullable(),
})

const pin = occurrence.pick({ id: true, public_id: true, location: true }).extend({
  modality: z.literal('presencial'),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
})

export async function publicClasses(request: Request, id?: string) {
  const headers = headersFor(request)
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers })
  const query = new URL(request.url).searchParams
  const profile = query.get('public_id')
  const offset = query.get('offset') ?? '0'
  if (id !== undefined && !z.uuid().safeParse(id).success) return fail(404, 'Clase no encontrada')
  if ((profile !== null && !z.uuid().safeParse(profile).success) || !/^\d{1,9}$/.test(offset)) {
    return fail(400, 'Parámetros inválidos')
  }
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  // Keep diagnostics server-side. Never log row data, credentials or request parameters.
  const unavailable = (stage: string, code?: string) => {
    console.error('[api/clases]', { stage, code })
    return fail(503, 'Clases no disponibles')
  }
  if (!url || !key) return unavailable('configuration')
  try {
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } })
    const args = {
      profile_id: profile, occurrence_id: id ?? null, page_offset: id ? 0 : Number(offset),
    }
    // Use the same publication and availability rules as booking_available.
    const { data, error } = await db.rpc('public_classes', args)
    if (error) return unavailable('public_classes', error.code)
    const result = z.array(occurrence).safeParse(data)
    if (!result.success) {
      const issue = result.error.issues[0]
      return unavailable('response', issue.code + ':' + issue.path.join('.'))
    }

    // Optional map data must never decide which classes can be listed or booked.
    const pins = new Map<string, z.infer<typeof pin>>()
    if (result.data.some(item => item.modality === 'presencial')) {
      try {
        const mapped = await db.rpc('public_mapped_classes', args).abortSignal(AbortSignal.timeout(3000))
        if (mapped.error) console.warn('[api/clases] public_mapped_classes', mapped.error.code)
        else if (Array.isArray(mapped.data)) {
          for (const item of mapped.data) {
            const point = pin.safeParse(item)
            if (point.success) pins.set(point.data.id, point.data)
          }
        }
      } catch {
        console.warn('[api/clases] map request failed')
      }
    }
    const classes = result.data.map(item => {
      const point = pins.get(item.id)
      if (!point || item.modality !== 'presencial' || point.public_id !== item.public_id ||
          point.location !== item.location) return item
      return { ...item, latitude: point.latitude, longitude: point.longitude }
    })
    if (!id) return Response.json(classes, { headers })
    const row = classes.find(item => item.id === id.toLowerCase())
    return row ? Response.json(row, { headers }) : fail(404, 'Clase no encontrada')
  } catch {
    return unavailable('request')
  }
}
