import 'server-only'

export const mailTitles = {
  smtp_test:'Correo de prueba de XDAW',
  welcome:'Te damos la bienvenida a XDAW',
  activation:'Tu cuenta de instructor está activa',
  license:'Licencia asignada',
  renewal:'Licencia renovada',
  reminder:'Tu licencia está por vencer',
  expired:'Tu licencia venció',
  certificate:'Certificado emitido',
  charge:'Nuevo cobro de prueba',
  paid:'Pago de prueba confirmado',
  confirmed:'Reserva confirmada',
  cancelled:'Reserva cancelada',
}
type Kind = Exclude<keyof typeof mailTitles,'smtp_test'>
export type Notification = {
  mail_id:string; event_type:Kind; source:string; recipient:string|null
  payload:{label:string; expires:string; days:number; reference:string; amount:number; participants:number; date:string; time:string}
}

export function mailConfig() {
  const env = process.env
  const origin = env.PORTAL_URL?.replace(/\/$/,'') || ''
  const start = Date.parse(env.NOTIFICATIONS_START_AT || '')
  const smtpReady = Boolean(env.SMTP_PASSWORD && env.SUPABASE_SECRET_KEY && env.NEXT_PUBLIC_SUPABASE_URL && origin.startsWith('https://') &&
    URL.canParse(origin) && new URL(origin).origin===origin)
  const ready = smtpReady && (env.CRON_SECRET?.length || 0)>=32 && Number.isFinite(start)
  const enabled = ready && env.NOTIFICATIONS_ENABLED==='true' && env.VERCEL_ENV==='production' && start<=Date.now()
  return {origin,start,enabled,ready,smtpReady}
}

const escape = (s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const date = (s:string)=>s.split('-').reverse().join('/')

function content({event_type:kind,payload:p,source}:Notification) {
  switch(kind) {
    case 'welcome': return ['Tu registro de instructor se completó. Para ingresar al portal, tu cuenta debe estar activa. Administración te avisará por correo.']
    case 'activation': return ['Ya puedes entrar al portal con tus credenciales para consultar tu perfil y tus recursos.', '/portal']
    case 'license':
    case 'renewal': return [p.label+' · Fecha de vencimiento '+date(p.expires)+'. Consulta tu documento en Mi licencia.', '/portal/licencias']
    case 'expired': return ['La licencia '+p.label+' venció el '+date(p.expires)+'. Contacta con Administración para revisar tu renovación.', '/portal/licencias']
    case 'reminder': return ['Quedan '+p.days+' días para el vencimiento de '+p.label+' el '+date(p.expires)+'. Contacta con Administración para renovarla.', '/portal/licencias']
    case 'certificate': return ['Tu certificado de nivel '+p.label+' está disponible para descargar en Mi licencia.', '/portal/licencias']
    case 'charge':
    case 'paid': return [p.label+' · CLP '+p.amount.toLocaleString('es-CL')+' · Referencia '+p.reference+'. Operación de prueba sin movimiento de dinero ni activación de licencias.', '/portal/pagos']
    case 'confirmed':
    case 'cancelled': return [p.label+' · '+date(p.date)+' a las '+p.time+' (Chile). Participantes: '+p.participants+'. Código de reserva: '+source+'.']
  }
}

export function renderMail(item:Notification,origin:string) {
  const [message,path] = content(item)
  return template(origin,mailTitles[item.event_type],message,path)
}

export function renderTestMail(origin:string) {
  return template(origin,mailTitles.smtp_test,'Este mensaje comprueba el envío de correo desde el portal XDAW. No necesitas realizar ninguna acción.')
}

function template(origin:string,title:string,message:string,path?:string) {
  const link = path ? origin+path : ''
  return {
    subject:'XDAW · '+title,
    text:[title,message,link].filter(Boolean).join('\n\n'),
    html:`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#111013;color:#faf6ef;font:16px/1.6 Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#1d1d1d;border-top:4px solid #ff964b">
<tr><td style="padding:28px 24px;overflow-wrap:anywhere;color:#faf6ef">
<img alt="XDAW" width="134" src="${escape(origin)}/brand/xdaw-logo.webp" style="display:block;max-width:100%;height:auto">
<h1 style="font-size:26px;line-height:1.2;margin:26px 0 14px">${escape(title)}</h1>
<p style="margin:0 0 22px;word-break:break-word">${escape(message)}</p>
${link ? '<a style="display:inline-block;padding:12px 20px;border-radius:5px;background:#ff964b;color:#111013;font-weight:bold;text-decoration:none" href="'+escape(link)+'">Abrir el portal</a>' : ''}
<p style="margin:26px 0 0;font-size:13px;color:#c3bfbc">Aviso automático de XDAW · Nunca te pediremos contraseñas por correo.</p>
</td></tr></table></td></tr></table></body></html>`
  }
}
