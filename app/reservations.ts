'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { reservationFilters } from '../lib/reservation-filters'
import { requireAccount } from '../lib/db'

const path = '/portal/reservas'
const action = z.object({
  booking: z.uuid(), expected: z.enum(['pending','confirmed']),
  decision: z.enum(['confirmed','cancelled']), confirm: z.literal('on'),
})

export async function manageReservation(form: FormData) {
  const { db } = await requireAccount()
  const input = action.safeParse(Object.fromEntries(form))
  const params = reservationFilters(key => form.get(key))
  function finish(message: string): never {
    params.set('mensaje',message)
    redirect(path + '?' + params)
  }
  if (!input.success) finish('Confirma la acción y revisa la reserva.')
  const { booking, expected, decision } = input.data
  const { data, error } = await db.rpc('manage_reservation', { booking, expected, decision })
  if (error || data === 'denied') finish('No se pudo gestionar esta reserva.')
  if (data === 'unavailable') finish('No hay suficientes cupos o la clase ya no está disponible.')
  if (data !== decision) finish('El estado de la reserva cambió. Revisa el listado actualizado.')
  revalidatePath(path)
  revalidatePath('/portal/clases')
  finish(decision === 'confirmed' ? 'Reserva confirmada.' : 'Reserva cancelada.')
}
