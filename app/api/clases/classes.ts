import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { headersFor } from '../directorio/directory'

const occurrence = z.object({
  id: z.uuid(), public_id: z.uuid(), instructor_name: z.string(), title: z.string(),
  description: z.string(), modality: z.enum(['presencial','online']), location: z.string(),
  starts_at: z.iso.datetime({ offset: true }), duration_minutes: z.number().int().positive(),
  capacity: z.number().int().positive(), available: z.number().int().nonnegative(),
  latitude: z.number().min(-90).max(90).nullish(),
  longitude: z.number().min(-180).max(180).nullish(),
  price_clp: z.number().int().nonnegative().nullable(),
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
  const unavailable = () => fail(503, 'Clases no disponibles')
  if (!url || !key) return unavailable()
  try {
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } })
    const args = {
      profile_id: profile, occurrence_id: id ?? null, page_offset: id ? 0 : Number(offset),
    }
    const mapped = await db.rpc('public_mapped_classes', args)
    const { data, error } = mapped.error?.code === 'PGRST202' || mapped.error?.code === '42883'
      ? await db.rpc('public_classes', args) : mapped
    const result = z.array(occurrence).safeParse(data)
    if (error || !result.success) return unavailable()
    if (!id) return Response.json(result.data, { headers })
    const row = result.data.find(item => item.id === id.toLowerCase())
    return row ? Response.json(row, { headers }) : fail(404, 'Clase no encontrada')
  } catch {
    return unavailable()
  }
}
