'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { publicLink as urlField } from '../lib/public-link'
import { authAdmin } from '../lib/auth-admin'
import { database, requireAccount } from '../lib/db'

const credentials = z.object({ email: z.email().max(254), password: z.string().min(8).max(128) })
const emailOnly = credentials.pick({ email: true })
const profileFields = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z.string().max(40), city: z.string().max(100), region: z.string().max(100),
  specialties: z.string().max(180), bio: z.string().max(1000), venue: z.string().max(200),
  social: urlField, social_2: urlField.optional(), social_3: urlField.optional(), photo: urlField,
})
const id = z.uuid()
const result = (path: string, message: string) => redirect(path + '?mensaje=' + encodeURIComponent(message))

export async function login(form: FormData) {
  const db = await database()
  const input = z.object({
    username: z.string().trim().min(1).max(254), password: z.string().min(1).max(1024),
  }).safeParse(Object.fromEntries(form))
  const denied = () => result('/acceso', 'No se pudo iniciar sesión. Verifica tus datos.')
  if (!db || !input.success) return denied()
  const { username, password } = input.data
  // Existing accounts can still use their original identifier during rollout.
  const legacy = z.email().safeParse(username).success
  const match = legacy ? null : (await authAdmin()?.rpc('portal_login', {
    handle: username.toUpperCase(),
  }).maybeSingle())?.data as { account_id: string; login_email: string } | null
  // Also route misses through Auth's password endpoint and rate limiting.
  const email = legacy ? username : match?.login_email || 'unassigned@login.xdaw.invalid'
  const { data, error } = await db.auth.signInWithPassword({ email, password })
  if (error || !data.user) return denied()
  if (!legacy && match?.account_id !== data.user.id) {
    await db.auth.signOut({ scope: 'local' })
    return denied()
  }
  redirect('/portal')
}

export async function signup(form: FormData) {
  const db = await database()
  const input = credentials.extend({ name: profileFields.shape.name }).safeParse(Object.fromEntries(form))
  const origin = process.env.PORTAL_URL
  if (!db || !origin || !input.success) return result('/registro', 'Revisa los campos y la disponibilidad del servicio.')
  const { email, password, name } = input.data
  const { error } = await db.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: new URL('/auth/confirm', origin).href } })
  return result('/registro', error ? 'No se pudo enviar la solicitud.' : 'Si corresponde, recibirás un correo de confirmación. La cuenta queda pendiente de aprobación.')
}

export async function recover(form: FormData) {
  const db = await database()
  const input = emailOnly.safeParse(Object.fromEntries(form))
  const origin = process.env.PORTAL_URL
  if (!db || !origin || !input.success) return result('/recuperar', 'Revisa el correo y la disponibilidad del servicio.')
  await db.auth.resetPasswordForEmail(input.data.email, { redirectTo: new URL('/auth/confirm', origin).href })
  return result('/recuperar', 'Si la cuenta existe, recibirás las instrucciones por correo.')
}

export async function reset(form: FormData) {
  const db = await database()
  const input = credentials.shape.password.safeParse(form.get('password'))
  const user = (await db?.auth.getUser())?.data.user
  if (!db || !input.success || !user) return result('/restablecer', 'Solicita un enlace válido e ingresa una contraseña de al menos ocho caracteres.')
  const { data: profile } = await db.from('profiles').select('must_change_password,revision').eq('id', user.id).maybeSingle()
  const admin = profile?.must_change_password ? authAdmin() : null
  if (!profile || (profile.must_change_password && !admin)) return result('/acceso', 'Vuelve a iniciar sesión o contacta con administración.')
  const { error } = await db.auth.updateUser({ password: input.data })
  if (error) return result('/restablecer', 'Elige una contraseña distinta de la anterior. Si la sesión venció, vuelve a ingresar.')
  if (admin) {
    const { data } = await admin.rpc('complete_password_change', {
      account_id: user.id, expected_revision: profile.revision,
    })
    if (data !== true) return result('/restablecer', 'Cambio pendiente. Vuelve a ingresar con tu nueva contraseña y repite el cambio.')
  }
  await db.auth.signOut()
  return result('/acceso', 'Contraseña actualizada.')
}

export async function logout() {
  await (await database())?.auth.signOut()
  redirect('/acceso')
}

export async function saveProfile(form: FormData) {
  const { db, user } = await requireAccount()
  const input = profileFields.safeParse(Object.fromEntries(form))
  if (!input.success) return result('/portal/perfil', 'Revisa los campos y los enlaces HTTPS.')
  const { error } = await db.rpc('update_my_profile', { fields: input.data, request_publication: form.get('publish') === 'on' })
  if (!error) revalidatePath('/portal', 'layout')
  return result('/portal/perfil', error ? 'No se pudo guardar el perfil.' : 'Perfil guardado.')
}

const adminProfile = z.object({
  id, revision: id, level_id: z.coerce.number().int().min(1).max(5), name: profileFields.shape.name,
  role: z.enum(['admin', 'instructor']), status: z.enum(['pending', 'active', 'suspended']),
  publication: z.enum(['private', 'requested', 'published']),
})

export async function manageProfile(form: FormData) {
  const { db, user, profile } = await requireAccount(true)
  const section = form.get('section')
  const path = '/portal/admin/' + (section === 'permisos' || section === 'administradores' ? section : 'instructores')
  const input = adminProfile.safeParse(Object.fromEntries(form))
  if (!input.success || input.data.id === user.id || form.get('confirm') !== 'on') return result(path, 'Revisa los campos. Tu cuenta se administra desde otra cuenta administradora.')
  const { id, revision, ...fields } = input.data
  if (profile.username !== 'ANYMUZZ' && fields.role !== 'instructor') {
    return result(path, 'Solo el administrador principal puede gestionar administradores.')
  }
  // Directory reviews and older forms must not reset unrelated permissions.
  const access = form.get('edit_access') === 'yes' ? {
    can_video: form.get('can_video') === 'on',
    can_document: form.get('can_document') === 'on',
    can_exclusive: form.get('can_exclusive') === 'on',
  } : {}
  const update = db.from('profiles').update({ ...fields, ...access }).eq('id', id).eq('revision', revision)
  if (profile.username !== 'ANYMUZZ') update.eq('role', 'instructor')
  const { error } = await update.select('id').single()
  revalidatePath('/portal/admin/administradores')
  revalidatePath('/portal/admin/instructores')
  revalidatePath('/portal/admin/permisos')
  return result(path, error ? 'No se pudo guardar la cuenta. Recarga la página y revisa los cambios recientes.' : 'Cuenta actualizada.')
}

const licenseFields = z.object({
  id: z.union([id, z.literal('')]), instructor_id: id,
  type: z.string().trim().min(1).max(100), starts: z.iso.date(), expires: z.iso.date(),
}).refine(fields => fields.starts <= fields.expires)

export async function manageLicense(form: FormData) {
  const { db } = await requireAccount(true)
  const input = licenseFields.safeParse(Object.fromEntries(form))
  if (!input.success) return result('/portal/admin/licencias', 'Revisa el instructor, el tipo y las fechas.')
  const { id, ...fields } = input.data
  const values = { ...fields, enabled: form.get('enabled') === 'on' }
  const { error } = id ? await db.from('licenses').update(values).eq('id', id) : await db.from('licenses').insert(values)
  return result('/portal/admin/licencias', error ? 'No se pudo guardar la licencia.' : 'Licencia guardada.')
}

const resourceFields = z.object({
  id: z.union([id, z.literal('')]), kind: z.enum(['video', 'document']),
  title: z.string().trim().min(1).max(160), category: z.string().trim().min(1).max(100),
  description: z.string().max(1000), audience: z.enum(['active', 'licensed', 'admin']),
})
const contentPath = '/portal/admin/contenido'
const allowedFiles: Record<string, Record<string, string>> = {
  video: { 'video/mp4': 'mp4', 'video/webm': 'webm' },
  document: { 'application/pdf': 'pdf' },
}

export async function manageContent(form: FormData) {
  const { db } = await requireAccount(true)
  const input = resourceFields.safeParse(Object.fromEntries(form))
  if (!input.success) return result(contentPath, 'Revisa los datos del recurso.')
  const { id, ...fields } = input.data
  const previous = id ? (await db.from('resources').select('path,kind').eq('id', id).single()).data : null
  if (id && !previous) return result(contentPath, 'El recurso ya no está disponible.')
  const file = form.get('file')
  const uploaded = file instanceof File && file.size > 0
  let path = previous?.path
  if (uploaded) {
    const extension = allowedFiles[fields.kind][file.type]
    if (!extension || file.size > 20 * 1024 * 1024) return result(contentPath, 'Usa PDF, MP4 o WebM según la categoría. Máximo 20 MB.')
    path = crypto.randomUUID() + '.' + extension
    const { error } = await db.storage.from('private-resources').upload(path, file, { contentType: file.type })
    if (error) return result(contentPath, 'No se pudo subir el archivo.')
  }
  if (!path || (!uploaded && previous?.kind !== fields.kind)) return result(contentPath, 'Adjunta un archivo compatible.')
  const values = { ...fields, path, is_exclusive: form.get('is_exclusive') === 'on' }
  const query = id
    ? db.from('resources').update(values).eq('id', id).eq('path', previous!.path)
    : db.from('resources').insert(values)
  const { error } = await query.select('id').single()
  if (error) {
    if (uploaded) await db.storage.from('private-resources').remove([path])
    return result(contentPath, 'No se pudo guardar el recurso. Recarga y vuelve a intentarlo.')
  }
  if (uploaded && previous) {
    const { error } = await db.storage.from('private-resources').remove([previous.path])
    if (error) return result(contentPath, 'Recurso actualizado. Quedó pendiente la limpieza del archivo anterior.')
  }
  return result(contentPath, 'Recurso guardado.')
}

export async function deleteContent(form: FormData) {
  const { db } = await requireAccount(true)
  const input = id.safeParse(form.get('id'))
  if (!input.success || form.get('confirm') !== 'on') return result(contentPath, 'Confirma la eliminación.')
  const { data, error } = await db.from('resources').delete().eq('id', input.data).select('path').single()
  if (error) return result(contentPath, 'No se pudo eliminar el recurso.')
  const removed = await db.storage.from('private-resources').remove([data.path])
  return result(contentPath, removed.error ? 'Recurso retirado. Quedó pendiente la limpieza del archivo.' : 'Recurso eliminado.')
}
