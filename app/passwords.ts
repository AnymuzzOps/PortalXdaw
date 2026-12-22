'use server'

import { randomBytes, randomUUID } from 'node:crypto'
import { z } from 'zod'
import { authAdmin } from '../lib/auth-admin'
import { requireAccount } from '../lib/db'
import { instructor, username } from '../lib/instructors'

const temporary = () => 'Xa7!' + randomBytes(24).toString('base64url')
const denied = { error: 'Operación no disponible. Revisa la cuenta y la configuración.' }
const single = instructor.extend({ username })

const administrator = z.strictObject({ name: instructor.shape.name, username })

export async function provision(input: unknown, confirmed: boolean) {
  const parsed = single.safeParse(input)
  if (!parsed.success || confirmed !== true) return denied
  return createAccount(parsed.data, false)
}

export async function createAdministrator(input: unknown, confirmed: boolean) {
  const parsed = administrator.safeParse(input)
  if (!parsed.success || confirmed !== true) return { error: 'Revisa el nombre y el usuario. Los nombres reservados no se pueden reutilizar.' }
  return createAccount({ ...parsed.data, level_id: 1, email: randomUUID() + '@login.xdaw.invalid' }, true)
}

async function createAccount(row: z.infer<typeof single>, isAdmin: boolean) {
  const { user, profile } = await requireAccount(true)
  const admin = authAdmin()
  if (!admin || (isAdmin && profile.username !== 'ANYMUZZ')) return denied
  const readState = () => admin.rpc('provision_state', { handle: row.username })
  const lookup = await readState()
  if (lookup.error || !Array.isArray(lookup.data)) return { error: 'No se pudo comprobar el usuario. Verifica la migración 006.' }
  if (lookup.data.length) {
    return { error: lookup.data.length === 1 && lookup.data[0].username === row.username
      ? 'Usuario existente. Abre su perfil para reiniciar la contraseña.'
      : 'Hay un alta incompleta o duplicada en Auth. Verifica el perfil antes de continuar.' }
  }
  const password = temporary()
  const { data, error } = await admin.auth.admin.createUser({
    email: row.email, password, email_confirm: true, user_metadata: { name: row.name },
    app_metadata: { xdaw_level: row.level_id, xdaw_username: row.username,
      ...(isAdmin ? { xdaw_role: 'admin', xdaw_creator: user.id } : {}) },
  })
  const state = await readState()
  if (state.error || !Array.isArray(state.data)) {
    return { error: 'No se pudo verificar el resultado. Actualiza la lista antes de reintentar.' }
  }
  if (error || !data.user) return { error: state.data.length
    ? 'El usuario ya figura en Auth. Revisa la cuenta existente antes de reintentar.'
    : 'Auth no confirmó el alta. Comprueba el correo y la disponibilidad del servicio.' }
  const created = state.data.length === 1 ? state.data[0] : null
  if (!created || created.account_id !== data.user.id || !created.must_change_password ||
      created.username !== row.username || created.level_id !== row.level_id ||
      created.role !== (isAdmin ? 'admin' : 'instructor') || created.status !== (isAdmin ? 'active' : 'pending')) {
    return { error: 'Cuenta creada en Auth con perfil incompleto. No la dupliques. Revisa el usuario y el rol en Supabase.' }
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
      (target.role !== 'instructor' && profile.username !== 'ANYMUZZ')) return denied
  const password = temporary()
  const { error } = await admin.auth.admin.updateUserById(id, {
    password, app_metadata: { xdaw_reset: { actor: user.id, revision } },
  })
  if (error) return denied
  const { data } = await db.from('profiles').select('revision,must_change_password').eq('id', id).single()
  if (!data?.must_change_password || data.revision === revision) return denied
  return { password }
}
