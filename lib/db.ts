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

export async function account(includeLicenses = false) {
  const db = await database()
  if (!db) return null
  const { data: { user } } = await db.auth.getUser()
  if (!user) return null
  // RLS checks active membership independently on the user's licenses.
  const [{ data: profile }, licenseResult] = await Promise.all([
    db.from('profiles').select('*').eq('id', user.id).maybeSingle(),
    includeLicenses
      ? db.from('licenses').select('*').eq('instructor_id', user.id).order('expires', { ascending: false })
      : null,
  ])
  return profile ? { db, user, profile, licenseResult } : null
}

export async function requireAccount(admin = false, includeLicenses = false) {
  const session = await account(includeLicenses)
  if (!session) redirect('/acceso')
  if (session.profile.status !== 'active' || (admin && session.profile.role !== 'admin')) {
    redirect('/denegado')
  }
  return session
}
