'use server'

import { redirect } from 'next/navigation'
import { requireAccount } from '../lib/db'
import { authAdmin } from '../lib/auth-admin'
import { configured, createCheckout, kinds, providers, safeCheckout, type Gateway } from '../lib/payments'

const admin = '/portal/admin/pagos'
const mine = '/portal/pagos'
const field = (form:FormData,key:string) => String(form.get(key)||'').trim()
function message(path:string,text:string):never {
  redirect(path+'?mensaje='+encodeURIComponent(text))
}

export async function settings(form:FormData) {
  const {db} = await requireAccount(true)
  const enabled = providers.filter(p=>form.has(p) && configured(p))
  const preferred = field(form,'preferred') as Gateway
  if (!providers.includes(preferred) || (enabled.length && !enabled.includes(preferred))) message(admin,'Selecciona una pasarela activa como predeterminada.')
  const {error} = await db.from('payment_settings').update({enabled,preferred}).eq('singleton',true).select('singleton').single()
  message(admin,error?'No se pudo guardar la configuración.':'Pasarelas actualizadas.')
}

export async function issueCharge(form:FormData) {
  const {db} = await requireAccount(true)
  const kind = field(form,'kind')
  const concept = field(form,'concept')
  const reference = field(form,'reference').toUpperCase()
  const amount = Number(field(form,'amount'))
  if (!Object.hasOwn(kinds,kind) || concept.length<2 || concept.length>80 || !/^[A-Z0-9_-]{3,48}$/.test(reference) ||
      !Number.isInteger(amount) || amount<1 || amount>99999999) message(admin,'Revisa concepto, referencia y monto en pesos.')
  const link = field(form,'link') || null
  const {error} = await db.from('payments').insert({
    kind,concept,reference,amount,instructor_id:field(form,'instructor'),
    license_id:kind==='license'||kind==='renewal'?link:null,certificate_id:kind==='certificate'?link:null
  })
  message(admin,!error?'Cobro de prueba creado.':error.code==='23505'?'Ya existe un cobro para esa referencia o documento.':'No se pudo crear el cobro. Revisa el instructor y el documento.')
}

export async function checkout(form:FormData) {
  const {db,user,profile} = await requireAccount()
  const service = authAdmin()
  const provider = field(form,'provider') as Gateway
  const id = field(form,'id')
  const email = field(form,'email')
  if (!service || profile.role!=='instructor' || !providers.includes(provider) || !configured(provider)) message(mine,'Pendiente de configuración')
  const {data} = await db.from('payment_settings').select('enabled').single()
  if (!data?.enabled.includes(provider)) message(mine,'Pasarela desactivada.')
  const payments = service.from('payments')
  const {data:row} = await payments.select('status,provider,checkout_url').eq('id',id).eq('instructor_id',user.id).maybeSingle()
  let destination = row?.checkout_url
  if (row?.status==='pending') {
    if (provider==='flow' && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254)) message(mine,'Flow requiere un correo válido.')
    // Solo el ganador de esta transición puede crear una orden externa.
    const {data:charge} = await payments.update({status:'creating',provider}).eq('id',id).eq('instructor_id',user.id)
      .eq('status','pending').select('id,amount,concept,order_ref,provider,provider_order,token').maybeSingle()
    if (!charge) message(mine,'Este cobro ya cambió. Revisa el historial.')
    try {
      const order = await createCheckout(charge,email)
      const {error} = await payments.update({...order,status:'checkout'}).eq('id',id).eq('status','creating').select('id').single()
      if (error) throw new Error()
      destination = order.checkout_url
    } catch {
      // Un timeout no demuestra que el proveedor no haya recibido la orden.
      await payments.update({status:'review'}).eq('id',id).eq('status','creating')
      message(mine,'No se pudo abrir la pasarela. Contacta con Administración antes de reintentar.')
    }
  } else if (row?.status!=='checkout' || row.provider!==provider) message(mine,'El cobro ya no está disponible.')
  if (provider==='webpay') redirect('/api/pagos/iniciar?id='+encodeURIComponent(id))
  redirect(safeCheckout(provider,destination).href)
}
