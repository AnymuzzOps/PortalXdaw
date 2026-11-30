import { database } from '../../../lib/db'

export async function GET() {
  const db = await database()
  if (!db) return Response.json({ error: 'Servicio sin configurar' }, { status: 503 })
  const { data, error } = await db.rpc('public_directory')
  return error ? Response.json({ error: 'Directorio no disponible' }, { status: 503 }) :
    Response.json(data, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } })
}
