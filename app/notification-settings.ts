'use server'

import { requireAccount } from '../lib/db'
import { revalidatePath } from 'next/cache'

export async function changeNotification(kind:string,enabled:boolean) {
  const {db} = await requireAccount(true)
  if (typeof enabled!=='boolean' || typeof kind!=='string' || !/^[a-z0-9_]{1,32}$/.test(kind)) return false
  const {error} = await db.from('notification_preferences').update({enabled}).eq('kind',kind)
    .eq('enabled',!enabled).select('kind').single()
  revalidatePath('/portal/admin/notificaciones')
  return !error
}
