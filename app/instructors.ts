'use server'

import { createClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireAccount } from '../lib/db'
import { instructor, previewCSV, type Instructor, type PreviewRow } from '../lib/instructors'

type AdminDB = Awaited<ReturnType<typeof requireAccount>>['db']

async function duplicates(db: AdminDB, emails: string[]) {
  const { data, error } = await db.rpc('existing_instructor_emails', { emails })
  if (error || !Array.isArray(data) || data.some(row => typeof row?.email !== 'string')) return null
  return new Set(data.map(row => row.email))
}

export async function previewInstructors(form: FormData): Promise<{ rows: PreviewRow[]; error?: string }> {
  const { db } = await requireAccount(true)
  const file = form.get('csv')
  let rows: PreviewRow[]
  if (file instanceof File && file.size) {
    if (file.size > 65536) return { rows: [], error: 'El máximo es 64 KB.' }
    try {
      rows = previewCSV(await file.text())
    } catch (error) {
      return { rows: [], error: error instanceof Error ? error.message : 'Archivo inválido.' }
    }
  } else {
    const input = instructor.safeParse({
      name: form.get('name'), email: form.get('email'), level_id: Number(form.get('level_id')),
    })
    if (!input.success) return { rows: [], error: 'Revisa nombre, correo y nivel.' }
    rows = [{ ...input.data, row: 1, error: '' }]
  }
  const found = await duplicates(db, rows.filter(row => !row.error).map(row => row.email))
  if (!found) return { rows: [], error: 'No se pudo comprobar si existen las cuentas. Intenta nuevamente.' }
  for (const row of rows) {
    if (found.has(row.email)) row.error = 'Cuenta existente. No se modificará.'
  }
  return { rows }
}

export async function createInstructors(batch: Instructor[], confirmed: boolean): Promise<string[]> {
  const { db } = await requireAccount(true)
  const input = z.array(instructor).min(1).max(5).safeParse(batch)
  if (!input.success || confirmed !== true) return []
  const emails = input.data.map(row => row.email)
  if (new Set(emails).size !== emails.length) return []
  const found = await duplicates(db, emails)
  const key = process.env.SUPABASE_SECRET_KEY
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!key || !url || !found) return []

  // Never use this client for profile updates or resource reads. Creation only, no upsert.
  const auth = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } })
  const results = await Promise.all(input.data.map(async row => {
    if (found.has(row.email)) return 'Cuenta existente. No se modificó.'
    try {
      const { data, error } = await auth.auth.admin.createUser({
        email: row.email, email_confirm: false, user_metadata: { name: row.name },
        app_metadata: { xdaw_level: row.level_id },
      })
      if (error || !data.user) return 'No creada. Comprueba el correo y Auth.'
      const { data: profile } = await db.from('profiles').select('level_id,status,role').eq('id', data.user.id).single()
      if (profile?.status !== 'pending' || profile.role !== 'instructor' || profile.level_id !== row.level_id) {
        return 'Creada en Auth. Revisa el perfil y nivel antes de aprobar.'
      }
      return ''
    } catch { return 'Resultado incierto. Comprueba la cuenta antes de reintentar.' }
  }))
  return results
}

const entry = z.object({
  id: z.number().int().min(1).max(5), revision: z.uuid(),
  name: z.string().trim().min(1).max(60), description: z.string().trim().max(300),
  videos: z.boolean(), documents: z.boolean(), exclusives: z.boolean(),
})

export async function saveLevels(form: FormData) {
  const { db } = await requireAccount(true)
  const path = '/portal/admin/permisos'
  const entries = z.array(entry).length(5).safeParse([1,2,3,4,5].map(id => {
    const field = (key: string) => form.get(id + '-' + key)
    return { id, revision: field('revision'), name: field('name'), description: field('description'),
      videos: field('videos') === 'on', documents: field('documents') === 'on', exclusives: field('exclusives') === 'on' }
  }))
  if (form.get('confirm') !== 'on' || !entries.success ||
      new Set(entries.data.map(row => row.name.toLowerCase())).size !== 5) {
    redirect(path + '?mensaje=Confirma+los+cambios+y+usa+cinco+nombres+distintos.')
  }
  const { error } = await db.rpc('save_instructor_levels', { entries: entries.data })
  if (error) redirect(path + '?mensaje=No+se+guardaron+los+cambios.+Recarga+y+revisa+los+niveles.')
  revalidatePath('/portal', 'layout')
  redirect(path + '?mensaje=Niveles+y+permisos+actualizados.')
}
