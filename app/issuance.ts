'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { authAdmin } from '../lib/auth-admin'
import { requireAccount } from '../lib/db'
import { renderDocument } from '../lib/issued-pdf'

function finish(message: string): never {
  redirect('/portal/admin/licencias?mensaje=' + encodeURIComponent(message))
}

const licenseFields = z.object({
  id: z.union([z.uuid(), z.literal('')]), instructor_id: z.uuid(),
  type: z.string().trim().min(1).max(100), starts: z.iso.date(), expires: z.iso.date(),
  enabled: z.boolean(),
}).refine(fields => fields.starts <= fields.expires)
type Assignment = z.infer<typeof licenseFields>
type Certificate = { kind:'certificate'; instructor:string; expires:string }
type DocumentRequest = Certificate | { kind:'license'; instructor:string; expires:string; assignment:Assignment }

export async function manageLicense(form: FormData) {
  const input = licenseFields.safeParse({ ...Object.fromEntries(form), enabled:form.get('enabled') === 'on' })
  if (!input.success) finish('Revisa el instructor, el tipo y las fechas.')
  const assignment = input.data
  return saveDocument({ kind:'license', instructor:assignment.instructor_id, expires:assignment.expires, assignment })
}

export async function issueDocument(form: FormData) {
  const parsed = z.object({ kind:z.literal('certificate'), instructor:z.uuid(), expires:z.iso.date() })
    .safeParse(Object.fromEntries(form))
  if (!parsed.success || form.get('confirm') !== 'on') finish('Revisa los datos y confirma la emisión.')
  return saveDocument(parsed.data)
}

async function saveDocument(data: DocumentRequest) {
  const { db } = await requireAccount(true)
  const { instructor, expires } = data
  const today = new Intl.DateTimeFormat('sv-SE',{ timeZone:'America/Santiago' }).format(new Date())
  const assignment = data.kind === 'license' ? data.assignment : null
  const saveLicense = (fields: Assignment, document: string|null, name: string|null, level: string|null) =>
    db.rpc('save_license_with_pdf',{
      p_license:fields.id || null, p_instructor:instructor, p_type:fields.type,
      p_starts:fields.starts, p_expires:expires, p_enabled:fields.enabled,
      p_document:document, p_holder:name, p_level:level, p_today:today,
    })
  if (assignment && (!assignment.enabled || expires < today)) {
    const { error } = await saveLicense(assignment,null,null,null)
    finish(error ? 'No se pudo guardar. Revisa si la licencia ya existe y la migración 013 está aplicada.' : 'Licencia guardada sin PDF activo.')
  }
  if (expires < today) finish('El vencimiento debe ser igual o posterior a la emisión.')
  const admin = authAdmin()
  if (!admin) finish('Falta configurar el almacenamiento privado del portal.')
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
  const bytes = await renderDocument(data.kind, member.name, level.name, today, expires, assignment?.starts)
    .catch(() => finish('No se pudo generar el PDF. Revisa la plantilla y los caracteres del nombre y nivel.'))
  const { error: upload } = await bucket.upload(path,bytes,{ contentType:'application/pdf',upsert:false })
  if (upload) finish('No se pudo guardar el PDF privado.')
  const { error } = assignment
    ? await saveLicense(assignment,id,member.name,level.name)
    : await db.rpc('register_issued_document',{
      p_id:id, p_instructor:instructor, p_kind:data.kind, p_license:null,
      p_holder:member.name, p_level:level.name, p_issued:today, p_expires:expires,
    })
  if (error) {
    // A lost response can follow a successful commit. Never delete an issued PDF.
    const check = await admin.from('issued_documents').select('id').eq('id',id).maybeSingle()
    if (check.error || (!check.data && !error.code)) finish('No se pudo verificar la emisión. Consulta el historial antes de reintentar.')
    if (!check.data) {
      const cleanup = await bucket.remove([path])
      if (cleanup.error) console.error('Pending PDF cleanup', id)
      if (assignment && error.code === 'PGRST202') finish('Aplica la migración 013 antes de guardar licencias.')
      if (assignment && error.code === '23505') finish('La licencia o su PDF ya existen. No se hicieron cambios.')
      finish(error.code === '23505' ? 'Ya existe un documento para esa licencia o certificación.' : 'No se pudo registrar el documento. Revisa los datos e inténtalo de nuevo.')
    }
  }
  if (assignment) {
    revalidatePath('/portal/licencias')
    revalidatePath('/portal/admin/licencias')
    finish('Licencia guardada y PDF disponible.')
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
