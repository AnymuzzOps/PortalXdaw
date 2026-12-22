export type Point = { lat: number; lng: number }
export type Suggestion = { address: string; point: Point }

// The public Photon instance is for occasional searches. Share the cooldown
// between editors, never query on keystrokes or drag, and limit in-memory reuse.
let nextSearch = 0
const cache = new Map<string, Suggestion[]>()

function parsePlace(feature: unknown): Suggestion | null {
  if (!feature || typeof feature !== 'object') return null
  const { geometry, properties } = feature as {
    geometry?: { coordinates?: unknown }; properties?: Record<string, unknown>
  }
  if (!Array.isArray(geometry?.coordinates) || !properties) return null
  const [lng, lat] = geometry.coordinates
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null
  const text = (key: string) => {
    const value = properties[key]
    return typeof value === 'string' ? value.trim() : ''
  }
  const road = text('street')
  const street = [road, text('housenumber')].filter(Boolean).join(' ')
  const parts = [text('name') === road ? '' : text('name'), street, text('district'), text('city'), text('state'), text('country')]
  const address = [...new Set(parts.filter(Boolean))].join(', ').slice(0, 200)
  return address ? { address, point: { lat, lng } } : null
}

export async function searchPlaces(query: string, signal: AbortSignal) {
  const key = query.toLowerCase()
  const cached = cache.get(key)
  if (cached) return cached
  if (Date.now() < nextSearch) return null
  nextSearch = Date.now() + 2000
  const params = new URLSearchParams({ q: query, limit: '5' })
  const response = await fetch('https://photon.komoot.io/api/?' + params, {
    credentials: 'omit', referrerPolicy: 'origin', signal,
  })
  if (response.status === 429) {
    const retry = response.headers.get('Retry-After') || '60'
    const until = /^\d+$/.test(retry) ? Date.now() + Number(retry)*1000 : Date.parse(retry)
    nextSearch = Math.max(Date.now() + 60000, until || 0)
    return null
  }
  if (!response.ok) throw Error('Geocoding unavailable')
  const data = await response.json()
  if (!Array.isArray(data?.features)) throw Error('Invalid geocoding response')
  const matches: Suggestion[] = []
  for (const feature of data.features.slice(0,5)) {
    const place = parsePlace(feature)
    if (place) matches.push(place)
  }
  if (cache.size >= 20) cache.clear()
  cache.set(key, matches)
  return matches
}
