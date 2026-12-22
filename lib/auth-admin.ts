import { createClient } from '@supabase/supabase-js'

// Only imported by server actions and route handlers. Never propagate the visitor's cookies.
export function authAdmin() {
  const key = process.env.SUPABASE_SECRET_KEY
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  return key && url ? createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }) : null
}
