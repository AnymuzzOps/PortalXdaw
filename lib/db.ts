import { cache } from 'react'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'

export async function database() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) return null
  const jar = await cookies()
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) => jar.set(name, value, options))
        } catch {
          // Server Components cannot write cookies. Actions and handlers can.
        }
      },
    },
  })
}

// React discards this memo after the server render. Never share users across requests.
const verifiedAccount = cache(async () => {
  const db = await database()
  if (!db) return null
  const { data: { user } } = await db.auth.getUser()
  if (!user) return null
  // PostgREST builders are lazy. Share the promise, not a builder that executes on each await.
  const profileQuery = Promise.resolve(db.from('profiles').select('*,level:instructor_levels(id,name,description)').eq('id', user.id).maybeSingle())
  return { db, user, profileQuery }
})

export async function account(includeLicenses = false) {
  const identity = await verifiedAccount()
  if (!identity) return null
  const { db, user, profileQuery } = identity
  // RLS checks active membership independently on the user's licenses.
  const [{ data: profile }, licenseResult] = await Promise.all([
    profileQuery,
    includeLicenses
      ? db.from('licenses').select('*').eq('instructor_id', user.id).order('expires', { ascending: false })
      : null,
  ])
  return profile ? { db, user, profile, licenseResult } : null
}

export async function requireAccount(admin = false, includeLicenses = false) {
  const session = await account(includeLicenses)
  if (!session) redirect('/acceso')
  if (session.profile.must_change_password) redirect('/restablecer?mensaje=Debes+cambiar+tu+contraseña+temporal.')
  if (session.profile.status !== 'active' || (admin && session.profile.role !== 'admin')) {
    redirect('/denegado')
  }
  return session
}
