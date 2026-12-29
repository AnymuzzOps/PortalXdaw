import { NextResponse } from 'next/server'
import { authAdmin } from '../../../../lib/auth-admin'
import { requireAccount } from '../../../../lib/db'
import { configured, origin, providers, safeCheckout, verifyMercado, verifyToken, type Gateway } from '../../../../lib/payments'

type Context = {params:Promise<{gateway:string}>}
const reply = (status:number) => new Response(null,{status,headers:{'Cache-Control':'no-store'}})
function back() {
  return NextResponse.redirect(origin+'/portal/pagos', {status:303,headers:{'Cache-Control':'no-store'}})
}

async function startWebpay(req:Request) {
  const {user,db,profile} = await requireAccount()
  const {data:settings} = await db.from('payment_settings').select('enabled').single()
  if (profile.role!=='instructor' || !configured('webpay') || !settings?.enabled.includes('webpay')) return reply(403)
  const {data} = await authAdmin()!.from('payments').select('checkout_url,token')
    .eq('id',new URL(req.url).searchParams.get('id') || '').eq('instructor_id',user.id).eq('status','checkout').eq('provider','webpay').maybeSingle()
  if (!data || !/^[a-zA-Z0-9_-]{16,128}$/.test(data.token)) return reply(404)
  const url = safeCheckout('webpay',data.checkout_url)
  const nonce = crypto.randomUUID()
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Webpay Plus</title>
    <form action="${url.href.replaceAll('&','&amp;').replaceAll('"','&quot;')}" method="post">
    <input type="hidden" name="token_ws" value="${data.token}"><button>Continuar a Webpay Plus</button></form>
    <script nonce="${nonce}">document.forms[0].submit()</script></html>`,{headers:{
      'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'nonce-"+nonce+"'; form-action "+url.origin
    }})
}

async function handle(req:Request,{params}:Context) {
  const {gateway} = await params
  if (gateway==='iniciar' && req.method==='GET') return startWebpay(req)
  if (gateway==='retorno' && origin.startsWith('https://')) return back()
  const provider = gateway as Gateway
  if (!providers.includes(provider) || (req.method==='GET' && gateway!=='webpay')) return reply(404)
  const service = authAdmin()
  if (!service || !configured(provider)) return reply(503)
  // Aceptar notificaciones de órdenes ya abiertas incluso si se deshabilitan nuevos checkouts.
  const payments = service.from('payments')
  const lookup = payments.select('id,amount,concept,order_ref,provider,provider_order,token,status,transaction_id').eq('provider',provider)
  const done = () => provider==='webpay' ? back() : reply(200)
  try {
    let result
    let charge
    if (provider==='mercadopago') {
      const p = await verifyMercado(req)
      if (!p) return reply(401)
      if (!p.approved) return done()
      const {data,error} = await lookup.eq('order_ref',p.ref).maybeSingle()
      if (error) return reply(503)
      if (!data || data.id!==p.charge || data.amount!==p.amount) return reply(409)
      charge = data
      result = {status:'paid',transaction:p.id}
    } else {
      const fields = req.method==='GET' ? new URL(req.url).searchParams : await req.formData()
      const token = fields.get(provider==='flow'?'token':'token_ws') || (provider==='webpay' && fields.get('TBK_TOKEN'))
      if (!token || typeof token!=='string' || token.length>256) return provider==='webpay'?back():reply(400)
      const {data,error} = await lookup.eq('token',token).maybeSingle()
      if (error) return reply(503)
      if (!data) return reply(404)
      if (data.status!=='checkout') return done()
      charge = data
      result = await verifyToken(data,fields.has('token_ws'))
    }
    if (!result.status) return done()
    if (charge.status==='paid') return charge.transaction_id===result.transaction ? done() : reply(409)
    const paid = result.status==='paid'
    const {error} = await payments.update({status:result.status,...(paid?{transaction_id:result.transaction,paid_at:new Date().toISOString()}:{})})
      .eq('id',charge.id).eq('provider',provider).eq('status','checkout')
    return error ? reply(503) : done()
  } catch {
    return provider==='webpay' ? back() : reply(503)
  }
}

export const POST = handle
export const GET = handle
