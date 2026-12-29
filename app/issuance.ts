'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { authAdmin } from '../lib/auth-admin'
import { requireAccount } from '../lib/db'
import { renderDocument } from '../lib/issued-pdf'

function finish(message: string): never {
  redirect('/portal/admin/licencias?mensaje=' + encodeURIComponent(message))
}

const issue = z.discriminatedUnion('kind', [
  z.object({ kind:z.literal('certificate'), instructor:z.uuid(), expires:z.iso.date() }),
  z.object({ kind:z.literal('license'), license:z.string().transform(value => value.split('|')).pipe(z.tuple([z.uuid(),z.uuid(),z.iso.date(),z.iso.date()])) }),
])

export async function issueDocument(form: FormData) {
  const { db } = await requireAccount(true)
  const parsed = issue.safeParse(Object.fromEntries(form))
  if (!parsed.success || form.get('confirm') !== 'on') finish('Revisa los datos y confirma la emisión.')
  const admin = authAdmin()
  if (!admin) finish('Falta configurar el almacenamiento privado del portal.')
  const data = parsed.data
  const today = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Santiago' }).format(new Date())
  let instructor: string, expires: string
  if (data.kind === 'license') {
    const [licenseId,owner,start,end] = data.license
    const { data: row } = await db.from('licenses').select('instructor_id,expires')
      .eq('id',licenseId).eq('instructor_id',owner).eq('starts',start).eq('expires',end)
      .eq('enabled',true).lte('starts',today).gte('expires',today).maybeSingle()
    if (!row) finish('Selecciona una licencia vigente.')
    instructor = row.instructor_id
    expires = row.expires
  } else {
    instructor = data.instructor
    expires = data.expires
  }
  if (expires < today) finish('El vencimiento debe ser igual o posterior a la emisión.')
  const holder = db.from('profiles').select('name,level_id').eq('id',instructor).eq('status','active')
  if (data.kind === 'certificate') holder.eq('role','instructor')
  const { data: member } = await holder.maybeSingle()
  if (!member?.level_id) finish(data.kind === 'license'
    ? 'Se requiere un titular activo con nivel asignado.'
    : 'Se requiere un instructor activo con nivel asignado.')
  const { data: level } = await db.from('instructor_levels').select('name').eq('id',member.level_id).maybeSingle()
  if (!level) finish('No se pudo verificar el nivel.')
  const id = crypto.randomUUID()
  const path = instructor + '/' + id + '.pdf'
  const bucket = admin.storage.from('issued-documents')
  const bytes = await renderDocument(data.kind, member.name, level.name, today, expires)
    .catch(() => finish('No se pudo generar el PDF. Revisa la plantilla y los caracteres del nombre y nivel.'))
  const { error: upload } = await bucket.upload(path,bytes,{ contentType:'application/pdf',upsert:false })
  if (upload) finish('No se pudo guardar el PDF privado.')
  const { error } = await db.rpc('register_issued_document',{
    p_id:id, p_instructor:instructor, p_kind:data.kind,
    p_license:data.kind === 'license' ? data.license[0] : null,
    p_holder:member.name, p_level:level.name, p_issued:today, p_expires:expires,
  })
  if (error) {
    // A lost response can follow a successful commit. Never delete an issued PDF.
    const check = await admin.from('issued_documents').select('id').eq('id',id).maybeSingle()
    if (check.error) finish('No se pudo verificar la emisión. Consulta el historial antes de reintentar.')
    if (!check.data) {
      const cleanup = await bucket.remove([path])
      if (cleanup.error) console.error('Pending PDF cleanup', id)
      finish(error.code === '23505' ? 'Ya existe un documento para esa licencia o certificación.' : 'No se pudo registrar el documento. Revisa los datos e inténtalo de nuevo.')
    }
  }
  finish('Documento emitido y disponible en el historial.')
}

export async function revokeDocument(form: FormData) {
  const { db } = await requireAccount(true)
  const id = z.uuid().safeParse(form.get('id'))
  if (!id.success || form.get('confirm') !== 'on') finish('Confirma la revocación.')
  const { error } = await db.rpc('revoke_issued_document',{ p_id:id.data })
  finish(error ? 'No se pudo revocar. Revisa el historial.' : 'Documento revocado.')
}
