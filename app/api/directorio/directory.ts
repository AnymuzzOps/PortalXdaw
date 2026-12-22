import { createClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { publicLink } from '../../../lib/public-link'

const website = 'https://anymuzzops.github.io'
const link = publicLink.catch('')

// Strip unexpected fields even if the database projection changes.
const profile = z.object({
  public_id: z.uuid(), name: z.string(), city: z.string(), region: z.string(),
  specialties: z.string(), bio: z.string(), venue: z.string(),
  photo: link, social: link, socials: z.array(link).transform(values => values.filter(Boolean)),
})

export function headersFor(request: Request) {
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' })
  if (request.headers.get('origin') === website) {
    headers.set('Access-Control-Allow-Origin', website)
    headers.set('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS')
    headers.set('Access-Control-Allow-Headers', 'Accept, Content-Type')
  }
  return headers
}

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: headersFor(request) })
}

export async function directory(request: Request, publicId?: string) {
  const headers = headersFor(request)
  const unavailable = () => Response.json({ error: 'Directorio no disponible' }, { status: 503, headers })
  const missing = () => Response.json({ error: 'Perfil no encontrado' }, { status: 404, headers })
  if (publicId !== undefined && !z.uuid().safeParse(publicId).success) return missing()
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return unavailable()

  try {
    // Never forward the portal session, even for signed-in administrators.
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
    const { data, error } = await db.rpc('public_directory', { profile_id: publicId ?? null })
    if (error) return unavailable()
    const result = z.array(profile).safeParse(data)
    if (!result.success) return unavailable()
    if (publicId === undefined) return Response.json(result.data, { headers })
    const match = result.data.find(item => item.public_id === publicId.toLowerCase())
    return match ? Response.json(match, { headers }) : missing()
  } catch {
    return unavailable()
  }
}
