import { searchPlaces } from '../../../lib/class-geocoding'

export async function POST(request: Request) {
  if (request.headers.get('x-class-location') !== '1') return new Response(null, { status: 403 })
  const value = await request.json().catch(() => null)
  return Response.json(await searchPlaces(value, request.signal), {
    headers: { 'Cache-Control': 'private, no-store' },
  })
}
