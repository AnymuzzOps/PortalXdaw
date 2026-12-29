import 'server-only'
import { createHmac, timingSafeEqual } from 'node:crypto'

export const gateways = { flow: 'Flow', webpay: 'Webpay Plus', mercadopago: 'Mercado Pago' }
export type Gateway = keyof typeof gateways
export const providers = Object.keys(gateways) as Gateway[]
export const kinds = { instructor: 'Instructor', license: 'Licencia', renewal: 'Renovación', certificate: 'Certificación' }
export const states = { pending: 'Pendiente', creating: 'Preparando', checkout: 'En proceso', paid: 'Pagado', cancelled: 'Cancelado', rejected: 'Rechazado', review: 'En revisión' }
export type Charge = { id:string; amount:number; concept:string; order_ref:string; provider:Gateway; provider_order:string; token:string }

const env = process.env
export const origin = env.PORTAL_URL?.replace(/\/$/, '') || ''
export function configured(provider: Gateway) {
  if (!env.SUPABASE_SECRET_KEY || !URL.canParse(origin) || !origin.startsWith('https://') || new URL(origin).origin !== origin) return false
  switch (provider) {
    case 'flow': return !!(env.FLOW_SANDBOX_API_KEY && env.FLOW_SANDBOX_SECRET_KEY)
    case 'webpay': return !!(env.WEBPAY_INTEGRATION_COMMERCE_CODE && env.WEBPAY_INTEGRATION_API_KEY)
    case 'mercadopago': return !!(env.MP_SANDBOX_ACCESS_TOKEN && env.MP_SANDBOX_WEBHOOK_SECRET && /^\d+$/.test(env.MP_SANDBOX_COLLECTOR_ID || ''))
  }
}

async function request(url:string, init:RequestInit) {
  const response = await fetch(url, { ...init, redirect:'error', cache:'no-store', signal:AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error('Proveedor no disponible')
  return response.json()
}

const flowBase = 'https://sandbox.flow.cl'
const tbk = 'https://webpay3gint.transbank.cl'
const mp = 'https://api.mercadopago.com'
function flow(params:Record<string,string>) {
  params.apiKey = env.FLOW_SANDBOX_API_KEY!
  const message = Object.keys(params).sort().map(key => key + params[key]).join('')
  const s = createHmac('sha256',env.FLOW_SANDBOX_SECRET_KEY!).update(message).digest('hex')
  const body = new URLSearchParams({...params,s})
  return params.token ? request(flowBase+'/api/payment/getStatus?'+body,{}) :
    request(flowBase+'/api/payment/create',{method:'POST',body})
}
function webpay(method:string, token='', body?:object) {
  return request(tbk+'/rswebpaytransaction/api/webpay/v1.2/transactions'+(token ? '/'+encodeURIComponent(token) : ''),{
    method, headers:{'Tbk-Api-Key-Id':env.WEBPAY_INTEGRATION_COMMERCE_CODE!, 'Tbk-Api-Key-Secret':env.WEBPAY_INTEGRATION_API_KEY!, 'Content-Type':'application/json'},
    body:body && JSON.stringify(body)
  })
}
function mercado(path:string, body?:object, id?:string) {
  return request(mp+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+env.MP_SANDBOX_ACCESS_TOKEN,
    'Content-Type':'application/json', ...(id ? {'X-Idempotency-Key':id} : {})},body:body && JSON.stringify(body)})
}
export function safeCheckout(provider:Gateway, value:string) {
  const url = new URL(value)
  const allowed = provider==='flow' ? [flowBase] : provider==='webpay' ? [tbk] :
    ['https://sandbox.mercadopago.cl','https://sandbox.mercadopago.com','https://sandbox.mercadopago.com.ar']
  if (!allowed.includes(url.origin) || url.username || url.password) throw new Error('Destino inválido')
  return url
}

export async function createCheckout(c:Charge,email:string) {
  const base = origin+'/api/pagos/'
  const back = base+'retorno'
  const ref = c.order_ref
  if (c.provider==='flow') {
    const data = await flow({commerceOrder:ref,subject:c.concept,currency:'CLP',amount:String(c.amount),email,urlConfirmation:base+'flow',urlReturn:back})
    if (!data.token || !data.flowOrder) throw new Error()
    const url = safeCheckout('flow',data.url)
    url.searchParams.set('token',data.token)
    return {checkout_url:url.href,token:data.token,provider_order:String(data.flowOrder)}
  }
  if (c.provider==='webpay') {
    const data = await webpay('POST','',{buy_order:ref,session_id:c.id,amount:c.amount,return_url:base+'webpay'})
    if (!/^[a-zA-Z0-9_-]{16,128}$/.test(data.token)) throw new Error()
    return {checkout_url:safeCheckout('webpay',data.url).href,token:data.token}
  }
  const seller = await mercado('/users/me')
  if (String(seller.id)!==env.MP_SANDBOX_COLLECTOR_ID || seller.site_id!=='MLC' ||
      !(seller.tags?.includes('test_user') || env.MP_SANDBOX_ACCESS_TOKEN?.startsWith('TEST-'))) throw new Error()
  const pref = await mercado('/checkout/preferences',{
    items:[{id:ref,title:c.concept,quantity:1,currency_id:'CLP',unit_price:c.amount}],
    external_reference:ref,metadata:{charge_id:c.id},back_urls:{success:back,pending:back,failure:back},
    notification_url:base+'mercadopago?source_news=webhooks'
  },c.id)
  if (!pref.id) throw new Error()
  return {checkout_url:safeCheckout('mercadopago',pref.sandbox_init_point).href,provider_order:pref.id}
}

export async function verifyToken(c:Charge, commit:boolean) {
  if (c.provider==='flow') {
    const p = await flow({token:c.token})
    if (String(p.flowOrder)!==c.provider_order || p.commerceOrder!==c.order_ref || p.currency!=='CLP' || Number(p.amount)!==c.amount) throw new Error()
    return {status:({2:'paid',3:'rejected',4:'cancelled'} as Record<number,string>)[p.status], transaction:c.provider_order}
  }
  // Un retorno repetido puede encontrar la transacción ya confirmada.
  const p = commit ? await webpay('PUT',c.token).catch(()=>webpay('GET',c.token)) : await webpay('GET',c.token)
  if (p.buy_order!==c.order_ref || p.session_id!==c.id || Number(p.amount)!==c.amount) throw new Error()
  const status = p.status==='AUTHORIZED' && p.response_code===0 ? 'paid' :
    p.status==='FAILED' ? 'rejected' : p.status==='REVERSED' ? 'cancelled' : undefined
  return {status,transaction:c.order_ref}
}

export async function verifyMercado(req:Request) {
  const id = new URL(req.url).searchParams.get('data.id')
  const rid = req.headers.get('x-request-id')
  const parts = req.headers.get('x-signature')?.split(',').map(v=>v.trim()) || []
  const ts = parts.find(v=>v.startsWith('ts='))?.slice(3)
  if (!id || !/^\d+$/.test(id) || !rid || !ts || !/^\d{10,13}$/.test(ts)) return
  const expected = createHmac('sha256',env.MP_SANDBOX_WEBHOOK_SECRET!).update('id:'+id+';request-id:'+rid+';ts:'+ts+';').digest()
  if (!parts.some(v=>/^v1=[a-f0-9]{64}$/i.test(v) && timingSafeEqual(expected,Buffer.from(v.slice(3),'hex')))) return
  const body = await req.json()
  if (body.type!=='payment' || String(body.data?.id)!==id) return
  const p = await mercado('/v1/payments/'+id)
  if (String(p.id)!==id || p.live_mode!==false || String(p.collector_id)!==env.MP_SANDBOX_COLLECTOR_ID || p.currency_id!=='CLP') return
  return {id,ref:p.external_reference,charge:p.metadata?.charge_id,amount:p.transaction_amount,approved:p.status==='approved'}
}
