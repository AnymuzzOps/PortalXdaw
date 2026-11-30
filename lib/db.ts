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

export async function account() {
  const db = await database()
  if (!db) return null
  const { data: { user } } = await db.auth.getUser()
  if (!user) return null
  const { data: profile } = await db.from('profiles').select('*').eq('id', user.id).maybeSingle()
  return profile ? { db, user, profile } : null
}

export async function requireAccount(admin = false) {
  const session = await account()
  if (!session) redirect('/acceso')
  if (session.profile.status !== 'active' || (admin && session.profile.role !== 'admin')) {
    redirect('/denegado')
  }
  return session
}
