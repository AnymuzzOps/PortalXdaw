import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function Home() {
  await connection()
  redirect(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ? '/portal' : '/demo')
}
