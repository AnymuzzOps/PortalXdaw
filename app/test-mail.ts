'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { requireAccount } from '../lib/db'
import { authAdmin } from '../lib/auth-admin'
import { mailConfig, renderTestMail } from '../lib/notifications'
import { createSmtp, from } from '../lib/smtp'

type Result = { ok:boolean; message:string; finished?:boolean }
const failure = (message:string):Result => ({ok:false,message})

function deliveryError(err:unknown) {
  const {code,responseCode} = (err ?? {}) as {code?:string;responseCode?:number}
  const messages = new Map([
    ['EAUTH','El servidor rechazó la autenticación. Revisa el buzón y SMTP_PASSWORD en Vercel.'],
    ['ETLS','No se pudo negociar STARTTLS. Revisa el certificado de mail.xdaw.cl.'],
    ['EDNS','No se pudo resolver mail.xdaw.cl. Revisa el DNS.'],
    ['ECONNECTION','No se pudo conectar a mail.xdaw.cl por el puerto 587.'],
    ['EENVELOPE','El servidor rechazó el remitente o el destinatario. Revisa la dirección.'],
    ['ETIMEDOUT','Se agotó el tiempo de espera del servidor SMTP.'],
    ['ESOCKET','Se interrumpió la conexión segura con SMTP.'],
  ])
  const rejected = typeof responseCode==='number' && Number.isInteger(responseCode) && responseCode>=400 && responseCode<600
  const uncertain = !rejected && (!code || !messages.has(code) || ['ETIMEDOUT','ESOCKET'].includes(code))
  const message = messages.get(code || '') || 'No se pudo completar el envío.'
  return {status:uncertain?'uncertain':'failed',message:message+(rejected?' Código SMTP '+responseCode+'.':'')+
    (uncertain?' Comprueba la entrega antes de volver a intentarlo.':'')}
}

export async function sendTestMail(_:Result,form:FormData):Promise<Result> {
  const {user} = await requireAccount(true)
  const db = authAdmin()
  const {smtpReady,origin} = mailConfig()
  if (!db || !smtpReady) return failure('Pendiente de configuración. Revisa SMTP_PASSWORD, PORTAL_URL y Supabase.')
  const address = z.email().max(254).safeParse(String(form.get('email') || '').trim())
  const id = z.uuid().safeParse(form.get('request'))
  if (!address.success || /\.invalid$/i.test(address.data)) return failure('Ingresa una dirección de correo válida.')
  if (!id.success) return failure('Vuelve a abrir el formulario para iniciar la prueba.')

  const outbox = db.from('notification_outbox')
  const now = Date.now()
  const {data:recent} = await outbox.select('id,created_at').eq('kind','smtp_test')
    .order('created_at',{ascending:false}).limit(10)
  if (!recent) return failure('No se pudo verificar el historial. No se envió el correo.')
  if (recent.length===10 && now-Date.parse(recent[9].created_at)<3600000) return failure('Se alcanzó el límite de 10 pruebas por hora para el portal.')
  if (recent.length && now-Date.parse(recent[0].created_at)<60000) return failure('Espera un minuto entre pruebas.')

  // Dos solicitudes concurrentes ven el mismo predecesor y compiten por la misma clave única.
  const {error} = await outbox.insert({
    id:id.data,kind:'smtp_test',event_key:'smtp_test:'+(recent[0]?.id || 'first'),
    source_id:user.id,status:'sending',claimed_at:new Date().toISOString()
  })
  if (error) return failure(error.code==='23505'?'Esta prueba ya se procesó o hay otra en curso. Revisa el historial.':'No se pudo registrar la prueba. No se envió el correo.')

  let status = 'sent'
  let message = 'El servidor SMTP aceptó el correo para '+address.data+'. Revisa la bandeja de entrada y el correo no deseado.'
  try {
    await createSmtp().sendMail({
      from:{name:'XDAW',address:from},to:{name:'',address:address.data},
      messageId:'<'+id.data+'@xdaw.cl>',...renderTestMail(origin)
    })
  } catch (err) {
    const result = deliveryError(err)
    status = result.status
    message = result.message
  }
  const saved = await outbox.update({
    status,error:status==='sent'?null:message,sent_at:status==='sent'?new Date().toISOString():null
  }).eq('id',id.data).eq('status','sending').select('id').single()
  revalidatePath('/portal/admin/notificaciones')
  if (saved.error) return {ok:false,finished:true,message:message+' No se pudo actualizar el historial. No repitas el envío sin comprobarlo.'}
  return {ok:status==='sent',message,finished:true}
}
