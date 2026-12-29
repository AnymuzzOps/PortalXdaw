import { z } from 'zod'
import { requireAccount } from '../../../../lib/db'

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, profile, user } = await requireAccount()
  const { id } = await params
  const missing = () => new Response(null,{ status:404, headers:{ 'Cache-Control':'private, no-store' } })
  if (!z.uuid().safeParse(id).success) return missing()
  const { data: row } = await db.from('issued_documents').select('instructor_id,kind')
    .eq('id',id).is('revoked_at',null).maybeSingle()
  if (!row || (profile.role !== 'admin' && row.instructor_id !== user.id)) return missing()
  const { data } = await db.storage.from('issued-documents').download(row.instructor_id+'/'+id+'.pdf')
  if (!data) return missing()
  const disposition = new URL(request.url).searchParams.has('descargar') ? 'attachment' : 'inline'
  const label = row.kind === 'license' ? 'licencia' : 'certificado'
  return new Response(data,{ headers:{
    'Content-Type':'application/pdf', 'Cache-Control':'private, no-store',
    'Content-Disposition':disposition+'; filename="XDAW-'+label+'-'+id+'.pdf"',
  } })
}
