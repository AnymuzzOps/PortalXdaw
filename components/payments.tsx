import Link from './portal-link'
import { Heading } from './shell'
import { DrawerAction } from './drawer'
import { SaveButton } from './submit'
import { ChargeForm } from './charge-form'
import { checkout, settings } from '../app/payment-actions'
import type { requireAccount } from '../lib/db'
import { configured, gateways, kinds, providers, states, type Gateway } from '../lib/payments'

type Session = Awaited<ReturnType<typeof requireAccount>>
const money = new Intl.NumberFormat('es-CL',{style:'currency',currency:'CLP'})
const date = new Intl.DateTimeFormat('es-CL',{dateStyle:'medium',timeZone:'America/Santiago'})
function options(labels:Record<string,string>) {
  return Object.entries(labels).map(([key,label])=><option key={key} value={key}>{label}</option>)
}

async function NewCharge({db}:Pick<Session,'db'>) {
  const [people,licenses,certificates] = await Promise.all([
    db.from('profiles').select('id,name,username').eq('role','instructor').eq('status','active').order('name'),
    db.from('licenses').select('id,instructor_id,type,expires').order('expires',{ascending:false}),
    db.from('issued_documents').select('id,instructor_id,level_name,issued').eq('kind','certificate').is('revoked_at',null).order('issued',{ascending:false})
  ])
  if (!people.data || !licenses.data || !certificates.data) return <p role="alert">No se pudieron consultar los instructores o sus documentos.</p>
  return <DrawerAction create label="Nuevo cobro"><ChargeForm kinds={kinds}
    members={people.data.map(m=>({id:m.id,name:m.name+' · '+m.username}))}
    licenses={licenses.data.map(l=>({...l,name:l.type+' · '+l.expires}))}
    certificates={certificates.data.map(c=>({...c,name:c.level_name+' · '+c.issued}))} /></DrawerAction>
}

// Originales de Flow y de los plugins WooCommerce de Transbank y Mercado Pago.
const logos = {
  flow: 'https://www.flow.cl/images/header/logo-flow.svg',
  webpay: '/payments/webpay.png',
  mercadopago: '/payments/mercadopago.svg',
}
type Bill = { id:string; provider:string|null; status:string; reference:string; concept:string; amount:number }

function CheckoutForm({row,p,preferred}:{row:Bill; p:Gateway; preferred:Gateway}) {
  return <form className="stack" action={checkout}>
    <input type="hidden" name="id" value={row.id} /><input type="hidden" name="provider" value={p} />
    {p==='flow' && !row.provider && <label>Correo para Flow<input name="email" type="email" autoComplete="email" maxLength={254} required /></label>}
    <SaveButton secondary={p!==preferred}>Continuar con {gateways[p]}</SaveButton>
  </form>
}

function GatewayCards({admin,enabled,preferred,bills}:{admin:boolean; enabled:Gateway[]; preferred:Gateway; bills:Bill[]}) {
  return <section className="gateway-grid" aria-label="Pasarelas de pago">
    {providers.map(p=>{
      const active = enabled.includes(p)
      const status = active ? (admin?'Habilitada':'Disponible') : !admin ? 'Próximamente' :
        configured(p) ? 'Desactivada' : 'Pendiente de configuración'
      const eligible = bills.filter(row=>row.status==='pending' || (row.status==='checkout' && row.provider===p))
      return <article className="panel gateway-card" key={p} data-provider={p}>
        <div className="gateway-logo"><img src={logos[p]} alt={gateways[p]} aria-hidden="true" referrerPolicy="no-referrer" /></div>
        <div className="gateway-title"><h3>{gateways[p]}</h3>
          {p==='flow' && <span className="tag mustard">Principal</span>}
        </div>
        <span className={active?'gateway-ready':'gateway-status'}>{status}</span>
        {admin ? active && preferred===p && <small>Predeterminada</small> :
          active && eligible.length ? <DrawerAction label={'Pagar con '+gateways[p]} context="Elige un cobro de esta página para continuar en sandbox.">
            <div className="stack">{eligible.map(row=><section className="panel form-panel" key={row.id}>
              <strong>{row.concept} · {money.format(row.amount)}</strong>
              <p>{row.reference}</p>
              <CheckoutForm row={row} p={p} preferred={preferred} />
            </section>)}</div>
          </DrawerAction> : <button className="button secondary" disabled>{active?'Sin cobros disponibles en esta página':'Pago no disponible'}</button>}
      </article>
    })}
  </section>
}

export async function Payments({session,param}:{session:Session; param:(key:string)=>string}) {
  const {db,profile} = session
  const admin = profile.role==='admin'
  const path = admin?'/portal/admin/pagos':'/portal/pagos'
  const status = param('filtro')
  const gateway = param('pasarela')
  const offset = /^\d{1,7}$/.test(param('desde')) ? Number(param('desde')) : 0
  const href = (desde:number)=>path+'?'+new URLSearchParams({filtro:status,pasarela:gateway,desde:String(desde)})
  const query = db.from('payments').select('id,reference,concept,kind,amount,status,provider,created_at,paid_at,profiles(name,username)')
    .order('created_at',{ascending:false}).order('id').range(offset,offset+20)
  if (Object.hasOwn(states,status)) query.eq('status',status)
  if (Object.hasOwn(gateways,gateway)) query.eq('provider',gateway)
  const [{data:config},{data:rows}] = await Promise.all([db.from('payment_settings').select('enabled,preferred').single(),query])
  if (!config || !rows) return <>
    {!admin && <Heading title="Mis pagos" description="Consulta tus cobros y descarga los comprobantes." />}
    <GatewayCards admin={admin} enabled={[]} preferred="flow" bills={[]} />
    <p className="notice" role="alert">No se pudieron cargar los pagos. Comprueba la configuración de Supabase.</p>
  </>
  const enabled = providers.filter(p=>config.enabled.includes(p) && configured(p))
  if (enabled.includes(config.preferred)) enabled.sort((a,b)=>Number(b===config.preferred)-Number(a===config.preferred))
  return <div className="stack">
    {!admin && <Heading title="Mis pagos" description="Consulta tus cobros y descarga los comprobantes." />}
    <p className="notice">Sandbox · Los pagos son de prueba. No se realizan cargos reales ni se activan licencias.</p>
    {admin && <div className="section-top">
      <NewCharge db={db} />
      <DrawerAction label="Configurar pasarelas"><form action={settings} className="stack">
        {providers.map(p=><label key={p} className="check"><input type="checkbox" name={p} disabled={!configured(p)} defaultChecked={enabled.includes(p)} />
          {gateways[p]}{!configured(p) && ' · Pendiente de configuración'}</label>)}
        <label>Predeterminada<select name="preferred" defaultValue={config.preferred}>{options(gateways)}</select></label>
        <SaveButton>Guardar cambios</SaveButton>
      </form></DrawerAction>
    </div>}
    <GatewayCards admin={admin} enabled={enabled} preferred={config.preferred} bills={rows.slice(0,20)} />
    <form className="filters panel" action={path}>
      <label>Estado<select name="filtro" defaultValue={status}><option value="">Todos</option>{options(states)}</select></label>
      <label>Pasarela<select name="pasarela" defaultValue={gateway}><option value="">Todas</option>{options(gateways)}</select></label>
      <button className="button secondary">Filtrar</button>
    </form>
    {!rows.length ? <p className="panel empty">No hay cobros para mostrar.</p> :
      <div className="panel table-wrap"><table><thead><tr><th>Concepto</th><th>Monto</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{rows.slice(0,20).map(row=>{
          const provider = row.provider as Gateway
          const person = Array.isArray(row.profiles)?row.profiles[0]:row.profiles
          const available = provider ? enabled.filter(p=>p===provider) : enabled
          const payable = !admin && ['pending','checkout'].includes(row.status)
          return <tr key={row.id}><th scope="row">{row.concept}
            {admin && <small>{person?.name} · {person?.username}</small>}
            <small>{kinds[row.kind as keyof typeof kinds]} · {row.reference} · {date.format(new Date(row.created_at))}</small></th>
            <td>{money.format(row.amount)}</td>
            <td><span className={'tag '+(row.status==='paid'?'success':'neutral')}>{states[row.status as keyof typeof states]}</span>
              <small>{gateways[provider]} {row.paid_at && date.format(new Date(row.paid_at))}</small></td>
            <td>{row.status==='paid' ? <a className="button secondary" href={'/api/pagos/comprobante?id='+row.id}>Comprobante PDF</a> :
              payable ? available.length ? <DrawerAction label={provider?'Continuar':'Pagar'} context={row.reference}>
                <p>{row.concept} · {money.format(row.amount)} · Sandbox</p>
                <div className="stack">{available.map(p=><CheckoutForm key={p} p={p} row={row} preferred={config.preferred} />)}</div>
              </DrawerAction> : <button className="button secondary" disabled>Próximamente</button> : '—'}</td>
          </tr>
        })}</tbody></table></div>}
    <nav className="section-top" aria-label="Historial de pagos">
      {offset>0 && <Link className="button secondary" href={href(Math.max(0,offset-20))}>Anterior</Link>}
      {rows.length>20 && <Link className="button secondary" href={href(offset+20)}>Siguiente</Link>}
    </nav>
  </div>
}
