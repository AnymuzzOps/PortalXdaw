'use server'

import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { authAdmin } from '../lib/auth-admin'
import { requireAccount } from '../lib/db'
import { instructor, username } from '../lib/instructors'

const temporary = () => 'Xa7!' + randomBytes(24).toString('base64url')
const denied = { error: 'Operación no disponible. Revisa la cuenta y la configuración.' }
const single = instructor.extend({ username })

export async function provision(input: unknown, confirmed: boolean) {
  const { db, profile } = await requireAccount(true)
  const admin = authAdmin()
  if (!admin || confirmed !== true) return denied
  const klau = input === 'KLAU'
  const parsed = single.safeParse(input)
  if (klau ? profile.username !== 'ANYMUZZ' : !parsed.success) return denied
  const row = klau ? {
    name: 'Klaudio', username: 'KLAU', level_id: 1, email: randomUUID() + '@login.xdaw.invalid',
  } : parsed.data!
  const lookup = await admin.rpc('portal_login', { handle: row.username })
  if (lookup.error || !Array.isArray(lookup.data)) return denied
  if (lookup.data.length) return { error: 'Usuario existente. No se modificó.' }
  const password = temporary()
  const { data, error } = await admin.auth.admin.createUser({
    email: row.email, password, email_confirm: true, user_metadata: { name: row.name },
    app_metadata: { xdaw_level: row.level_id, xdaw_username: row.username,
      ...(klau ? { xdaw_bootstrap: 'KLAU' } : {}) },
  })
  if (error || !data.user) return { error: 'Alta rechazada. Comprueba si el usuario o correo ya existe.' }
  const { data: created } = await db.from('profiles').select('username,role,status,level_id,must_change_password')
    .eq('id', data.user.id).single()
  if (!created?.must_change_password || created.username !== row.username || created.level_id !== row.level_id ||
      created.role !== (klau ? 'admin' : 'instructor') || created.status !== (klau ? 'active' : 'pending')) {
    return { error: 'Revisa el alta en Auth y el perfil antes de continuar.' }
  }
  return { password }
}

export async function restartPassword(id: string, revision: string, confirmed: boolean) {
  const { db, user, profile } = await requireAccount(true)
  const admin = authAdmin()
  if (!admin || confirmed !== true || !z.uuid().safeParse(id).success ||
      !z.uuid().safeParse(revision).success || id === user.id) return denied
  const { data: target } = await db.from('profiles').select('role,username,revision')
    .eq('id', id).eq('revision', revision).single()
  if (!target?.username || target.username === 'ANYMUZZ' ||
      (target.role !== 'instructor' && !(target.username === 'KLAU' && profile.username === 'ANYMUZZ'))) return denied
  const password = temporary()
  const { error } = await admin.auth.admin.updateUserById(id, {
    password, app_metadata: { xdaw_reset: { actor: user.id, revision } },
  })
  if (error) return denied
  const { data } = await db.from('profiles').select('revision,must_change_password').eq('id', id).single()
  if (!data?.must_change_password || data.revision === revision) return denied
  return { password }
}
