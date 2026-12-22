import { permits } from '../../../lib/levels'
import { NextRequest, NextResponse } from 'next/server'
import { account } from '../../../lib/db'
import { z } from 'zod'

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await account()
  const { id } = await params
  if (session?.profile.must_change_password || session?.profile.status !== 'active' || !z.uuid().safeParse(id).success) return new Response(null, { status: 404 })
  const { data: resource } = await session.db.from('resources').select('path,title,kind,is_exclusive').eq('id', id).maybeSingle()
  if (!resource || !permits(session.profile, resource.kind, resource.is_exclusive)) return new Response(null, { status: 404 })
  const download = resource.kind === 'document' && request.nextUrl.searchParams.has('descargar')
  const { data } = await session.db.storage.from('private-resources').createSignedUrl(resource.path, 120, { download: download ? resource.title + '.pdf' : false })
  if (!data) return new Response(null, { status: 404 })
  return NextResponse.redirect(data.signedUrl, { headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' } })
}
