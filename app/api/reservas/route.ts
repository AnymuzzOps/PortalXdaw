import { createHmac } from 'node:crypto'
import { isIP } from 'node:net'
import { z } from 'zod'
import { authAdmin } from '../../../lib/auth-admin'
import { headersFor } from '../directorio/directory'

const input = z.strictObject({
  class_id: z.uuid(),
  name: z.string().trim().min(2).max(100).regex(/^[^\p{Cc}]+$/u),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  participants: z.number().int().min(1).max(10000),
})
const receipt = z.object({ code: z.uuid(), status: z.literal('pending') })

function headers(request: Request) {
  const result = headersFor(request)
  if (result.has('Access-Control-Allow-Origin')) result.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  return result
}

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: headers(request) })
}

async function payload(request: Request) {
  const reader = request.body?.getReader()
  if (!reader) return null
  const buffer = new Uint8Array(4096)
  let used = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (used + value.length > buffer.length) {
      await reader.cancel()
      return null
    }
    buffer.set(value, used)
    used += value.length
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0,used)))
}

export async function POST(request: Request) {
  const responseHeaders = headers(request)
  const fail = (status: number, error: string) => Response.json({ error }, { status, headers: responseHeaders })
  const origin = request.headers.get('origin')
  if (origin && origin !== new URL(request.url).origin && !responseHeaders.has('Access-Control-Allow-Origin')) {
    return fail(403, 'Origen no permitido.')
  }
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail(415, 'Se requiere JSON.')
  }
  const parsed = input.safeParse(await payload(request).catch(() => null))
  if (!parsed.success) return fail(400, 'Revisa la clase, nombre, correo y cantidad de participantes.')
  const unavailable = () => fail(503, 'Reservas no disponibles.')
  const db = authAdmin()
  const secret = process.env.SUPABASE_SECRET_KEY
  if (!db || !secret) return unavailable()
  // Vercel overwrites this header at the edge. Untrusted hosts share a fallback quota.
  const ip = process.env.VERCEL === '1' ? request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() : ''
  const digest = (value: string) => createHmac('sha256', secret).update('reservations:' + value).digest('hex')
  const { class_id, name, email, participants } = parsed.data
  try {
    const { data, error } = await db.rpc('request_reservation', {
      target: class_id, guest: name, contact: email, seats: participants,
      ip_key: digest('ip:' + (ip && isIP(ip) ? ip : 'shared')), email_key: digest('email:' + email),
    })
    if (error) return unavailable()
    if (data?.error === 'limited') {
      responseHeaders.set('Retry-After','600')
      return fail(429, 'Demasiadas solicitudes. Intenta de nuevo en diez minutos.')
    }
    if (data?.error === 'unavailable') return fail(409, 'No se pudo reservar. Comprueba la disponibilidad o si ya enviaste una solicitud.')
    const valid = receipt.safeParse(data)
    if (!valid.success) return unavailable()
    return Response.json(valid.data, { status: 201, headers: responseHeaders })
  } catch {
    return unavailable()
  }
}
