import { timingSafeEqual } from 'node:crypto'
import { createSmtp, from } from '../../../../lib/smtp'
import { z } from 'zod'
import { authAdmin } from '../../../../lib/auth-admin'
import { mailConfig, renderMail, type Notification } from '../../../../lib/notifications'

export const runtime = 'nodejs'
export const maxDuration = 60
const reply = (status:number) => new Response(null,{status,headers:{'Cache-Control':'no-store'}})

async function processQueue(req:Request) {
  const secret = process.env.CRON_SECRET
  const actual = Buffer.from(req.headers.get('authorization') || '')
  const expected = Buffer.from('Bearer '+secret)
  if (!secret || secret.length<32 || actual.length!==expected.length || !timingSafeEqual(actual,expected)) return reply(401)
  const {enabled,origin,start} = mailConfig()
  if (process.env.VERCEL_ENV!=='production') return reply(204)
  const db = authAdmin()
  if (!db) return reply(503)
  const deadline = Date.now()+32000
  const outbox = db.from('notification_outbox')
  // Un evento recibido con el sistema apagado no se recupera al volver a habilitarlo.
  if (!enabled) {
    const {error} = await outbox.update({status:'skipped',error:'Envíos automáticos desactivados',guest_email:null})
      .eq('status','pending').lte('created_at',new Date().toISOString())
    return reply(error?503:204)
  }
  const stale = await outbox.update({status:'uncertain',error:'Envío interrumpido. Verificar en SMTP antes de reenviar.'})
    .eq('status','sending').lt('claimed_at',new Date(Date.now()-600000).toISOString())
  const startAt = new Date(Math.max(start,Date.now()-3600000)).toISOString()
  const beforeActivation = await outbox.update({status:'skipped',error:'Evento anterior a la activación',guest_email:null})
    .eq('status','pending').lt('created_at',new Date(start).toISOString())
  const old = await outbox.update({status:'skipped',error:'Más de una hora en cola',guest_email:null})
    .eq('status','pending').lt('created_at',startAt)
  if (stale.error || beforeActivation.error || old.error) return reply(503)
  if (req.method==='GET' && (await db.rpc('schedule_license_mail')).error) return reply(503)

  const smtp = createSmtp()
  for (let i=0; i<100 && Date.now()<deadline; i++) {
    const {data,error} = await db.rpc('claim_notification',{start_at:startAt}).maybeSingle()
    if (error) return reply(503)
    if (!data) break
    const item = data as Notification
    let status = 'skipped'
    let reason:string|null = null
    let stop = false
    const address = item.recipient
    if (!address) reason = 'La consulta no devolvió un destinatario'
    else if (/\.invalid$/i.test(address)) reason = 'Dirección interna de acceso sin buzón de correo'
    else if (address.length>254 || !z.email().safeParse(address).success) reason = 'Formato de correo inválido'
    else {
      try {
        await smtp.sendMail({
          from:{name:'XDAW',address:from},to:{name:'',address},
          messageId:'<'+item.mail_id+'@xdaw.cl>',...renderMail(item,origin)
        })
        status = 'sent'
        reason = null
      } catch (err) {
        // Nunca persistir la respuesta SMTP completa, que puede contener datos personales.
        const {code,responseCode} = err as {code?:string;responseCode?:number}
        const known = ['EAUTH','ETLS','ECONNECTION','EDNS','EENVELOPE','ETIMEDOUT','ESOCKET'].find(c=>c===code)
        status = responseCode || (known && !['ETIMEDOUT','ESOCKET'].includes(known)) ? 'failed' : 'uncertain'
        reason = 'SMTP · '+(known || 'Error de entrega')+(Number.isInteger(responseCode)?' '+responseCode:'')
        stop = known!=='EENVELOPE'
      }
    }
    const result = await outbox.update({status,error:reason,sent_at:status==='sent'?new Date().toISOString():null})
      .eq('id',item.mail_id).eq('status','sending').select('id').single()
    if (result.error || stop) return reply(503)
  }
  return reply(204)
}

export const GET = processQueue
export const POST = processQueue
