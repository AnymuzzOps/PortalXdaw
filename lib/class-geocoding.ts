import 'server-only'

import { z } from 'zod'
import { account } from './db'

export type Point = { lat: number; lng: number }
export type Suggestion = { address: string; point: Point }
export type Result = { places: Suggestion[] } | { error: 'session' | 'invalid' | 'limited' | 'timeout' | 'network' | 'provider' }

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
const input = z.union([z.string().trim().min(3).max(200).regex(/^[^\p{Cc}]+$/u), point])
const feature = z.object({
  geometry: z.object({ type: z.literal('Point'), coordinates: z.array(z.number()).min(2) }),
  properties: z.record(z.string(), z.unknown()),
})

// Throttle searches and marker lookups. Share backoff within each server process.
let nextSearch = 0
const cache = new Map<string, { expires: number; places: Suggestion[] }>()

function parsePlace(value: unknown): Suggestion | null {
  const parsed = feature.safeParse(value)
  if (!parsed.success) return null
  const { geometry, properties } = parsed.data
  const [lng, lat] = geometry.coordinates
  if (!point.safeParse({ lat, lng }).success) return null
  const text = (key: string) => {
    const field = properties[key]
    return typeof field === 'string' || typeof field === 'number' ? String(field).trim() : ''
  }
  if (text('countrycode').toUpperCase() !== 'CL') return null
  const road = text('street')
  const street = [road, text('housenumber')].filter(Boolean).join(' ')
  const parts = [text('name') === road ? '' : text('name'), street, text('district'), text('city'), text('state')]
  const address = [...new Set(parts.filter(Boolean))].join(', ').slice(0, 200)
  return address ? { address, point: { lat, lng } } : null
}

export async function searchPlaces(value: unknown, cancellation: AbortSignal): Promise<Result> {
  const parsed = input.safeParse(value)
  if (!parsed.success) return { error: 'invalid' }
  const session = await account()
  if (!session || session.profile.status !== 'active' || session.profile.must_change_password) {
    return { error: 'session' }
  }
  const query = parsed.data
  const url = typeof query === 'string'
    ? new URL('https://photon.komoot.io/api')
    : new URL('https://photon.komoot.io/reverse')
  url.search = typeof query === 'string'
    ? new URLSearchParams({ q: query.replace(/\s+/g, ' '), countrycode: 'CL', limit: '5' }).toString()
    : new URLSearchParams({ lat: String(query.lat), lon: String(query.lng), radius: '0.15', limit: '1' }).toString()

  const key = session.user.id + ':' + url.href.toLowerCase()
  const cached = cache.get(key)
  if (cached && cached.expires > Date.now()) return { places: cached.places }
  cancellation.throwIfAborted()
  if (Date.now() < nextSearch) return { error: 'limited' }
  nextSearch = Date.now() + 2000

  const signal = AbortSignal.any([cancellation, AbortSignal.timeout(9000)])
  try {
    const response = await fetch(url, {
      signal, cache: 'no-store',
      headers: { 'User-Agent': 'PortalXdaw/1.0 (+https://portal-xdaw.vercel.app/)', Accept: 'application/json' },
    })
    if (response.status === 429 || response.headers.has('retry-after') && !response.ok) {
      const retry = response.headers.get('retry-after') || '60'
      const until = /^\d+$/.test(retry) ? Date.now() + Number(retry)*1000 : Date.parse(retry)
      nextSearch = Math.max(Date.now() + 60000, until || 0)
      return { error: 'limited' }
    }
    if (!response.ok) {
      console.warn('Photon HTTP', response.status)
      return { error: 'provider' }
    }
    const data = await response.json()
    if (!Array.isArray(data?.features)) return { error: 'provider' }
    const places = data.features.slice(0,5).map(parsePlace).filter((item: Suggestion | null) => item !== null)
    if (cache.size >= 40) cache.clear()
    cache.set(key, { places, expires: Date.now() + 300000 })
    return { places }
  } catch (error) {
    if (signal.aborted) return { error: 'timeout' }
    if (error instanceof SyntaxError) return { error: 'provider' }
    return { error: 'network' }
  }
}
