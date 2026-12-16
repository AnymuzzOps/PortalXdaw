import Link from 'next/link'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, CalendarDays, CircleCheck, Clapperboard, FileText, Megaphone, Play, Search, ShieldCheck } from 'lucide-react'
import { currentLicense, dateLabel, licenseStatus, licenseValidity, type License } from '../lib/demo'
import { saveProfile } from '../app/actions'
import { Heading } from './shell'

export type Resource = { id: string; kind: string; title: string; category: string; description: string; image?: string }
export type Profile = { name: string; status: string; publication: string; phone: string; city: string; region: string; specialties: string; bio: string; venue: string; social: string; photo: string }

export function StatusTag({ status, children }: { status: string; children?: React.ReactNode }) {
  const tone = ['active', 'published', 'Vigente'].includes(status) ? 'cyan'
    : ['pending', 'requested', 'Programada', 'Próxima a vencer'].includes(status) ? 'orange'
    : ['suspended', 'Vencida', 'Inactiva'].includes(status) ? 'magenta' : 'neutral'
  return <span className={'tag ' + tone}>{children ?? status}</span>
}

function LicenseMeter({ license }: { license: License }) {
  const validity = licenseValidity(license)
  if (!validity) return null
  const { remaining, total } = validity
  return <meter className="validity" aria-label="Vigencia restante" min={0} max={total} value={remaining}
    aria-valuetext={remaining + ' de ' + total + ' días'} />
}

export function Dashboard({ profile, license, base }: { profile: Profile; license?: License; base: string }) {
  return <>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow"><span /> EXOTIC DANCE WORKOUT</div>
        <h1>Bienvenido a tu<br />espacio <em>XDAW.</em></h1>
        <p>{profile.name}, aquí tienes tus recursos, novedades y la información de tu licencia.</p>
        <Link className="button primary" href={base + '/videos'}>Explorar videos <ArrowUpRight size={17} /></Link>
      </div>
    </section>
    <div className="overview">
      <section className="panel license-panel">
        <div className="card-top"><span className="iconbox orange"><ShieldCheck size={22} /></span><StatusTag status={license ? licenseStatus(license) : 'Sin licencia'} /></div>
        <h2>Licencia XDAW</h2><p>{license?.type || 'Aún no tienes una licencia asignada.'}</p>
        {license && <LicenseMeter license={license} />}
        <div className="license-bottom"><span><CalendarDays size={17} /> {license ? 'Vence el ' + dateLabel(license.expires) : 'Sin fecha de vencimiento'}</span><Link href={base + '/licencias'} aria-label="Ver mi licencia"><ArrowRight size={20} /></Link></div>
      </section>
      <section className="panel account-panel">
        <div className="card-top">{profile.photo ? <img className="avatar big" src={profile.photo} alt="" /> : <span className="avatar big" aria-hidden="true">{profile.name.split(' ').slice(0, 2).map(word => word[0]).join('')}</span>}<StatusTag status={profile.status}><CircleCheck size={14} /> Cuenta activa</StatusTag></div>
        <h2>{profile.name}</h2><p>{[profile.city, profile.region].filter(Boolean).join(' · ') || 'Cuenta XDAW'}</p>
        <Link className="inline-link" href={base + '/perfil'}>Editar mi perfil <ArrowRight size={17} /></Link>
      </section>
    </div>
    <section className="quick-section"><h2>Accesos rápidos</h2>
      <div className="quick-grid">
        <Link className="panel quick" href={base + '/videos'}><span className="iconbox magenta"><Clapperboard size={22} /></span><span><strong>Biblioteca audiovisual</strong><small>Videos exclusivos para instructores</small></span><ArrowUpRight size={18} /></Link>
        <Link className="panel quick" href={base + '/documentos'}><span className="iconbox cyan"><FileText size={22} /></span><span><strong>Biblioteca documental</strong><small>Manuales, guías y material educativo</small></span><ArrowUpRight size={18} /></Link>
      </div>
    </section>
    <section className="panel news"><span className="iconbox orange"><Megaphone size={21} /></span><div><h2>Novedades XDAW</h2><p>{base === '/demo' ? 'Ejemplo de comunicación: consulta el material de apoyo para planificar tus clases.' : 'No hay comunicados nuevos.'}</p></div></section>
  </>
}

const publicFields = [
  ['name', 'Nombre'], ['photo', 'URL HTTPS de la fotografía'], ['city', 'Ciudad'], ['region', 'Región'],
  ['specialties', 'Especialidades XDAW'], ['venue', 'Ubicación de clases'], ['social', 'Red social profesional (HTTPS)'],
] as const
const publication: Record<string, string> = { private: 'Privado', requested: 'En revisión', published: 'Publicado' }

export function ProfilePage({ profile, demo, email }: { profile: Profile; demo: boolean; email?: string }) {
  return <><Heading title="Mi perfil" description="Actualiza tu información y revisa el estado de tu perfil público." />
    <form action={demo ? undefined : saveProfile} className="stack">
      <section className="panel form-panel"><div className="section-top"><h2>Datos para el directorio</h2><StatusTag status={profile.publication}>{publication[profile.publication]}</StatusTag></div>
        <p>Estos datos podrán aparecer en la web oficial después de la aprobación administrativa.</p>
        <fieldset disabled={demo} className="fields">
          {publicFields.map(([key, label]) => <label key={key}>{label}<input type={key === 'photo' || key === 'social' ? 'url' : 'text'} name={key} defaultValue={profile[key]} required={key === 'name'} /></label>)}
          <label className="wide">Biografía profesional<textarea name="bio" rows={4} maxLength={1000} defaultValue={profile.bio} /></label>
          <label className="check wide"><input type="checkbox" name="publish" /> Solicitar publicación en el directorio</label>
        </fieldset>
      </section>
      <section className="panel form-panel"><h2>Contacto privado</h2><p>Información disponible para tu cuenta y la administración.</p>
        <fieldset disabled={demo} className="fields"><label>Correo de acceso<input value={email || 'Sin correo demostrativo'} readOnly /></label><label>Teléfono<input type="tel" name="phone" defaultValue={profile.phone} maxLength={40} /></label></fieldset>
      </section>
      {demo ? <p className="muted">Perfil de ejemplo. La edición se habilita con una cuenta activa.</p> : <button className="button primary">Guardar cambios</button>}
    </form></>
}

export function Library({ resources, kind, search, category, selected, demo }: {
  resources: Resource[]; kind: string; search: string; category: string; selected: string; demo: boolean
}) {
  const videos = kind === 'video'
  const all = resources.filter(item => item.kind === kind)
  const categories = [...new Set(all.map(item => item.category))].sort()
  const filtered = all.filter(item => (!category || item.category === category) &&
    (item.title + ' ' + item.description).toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es')))
  const active = all.find(item => item.id === selected)
  const itemLink = (id: string) => '?' + new URLSearchParams({ ...(search && { q: search }), ...(category && { categoria: category }), recurso: id })
  return <><Heading title={videos ? 'Biblioteca audiovisual' : 'Biblioteca documental'} description={videos ? 'Explora videos de técnica, coreografía y entrenamiento.' : 'Encuentra manuales, guías y materiales para tus clases.'} />
    <form className="filters"><label>Buscar<input name="q" type="search" placeholder="Título o descripción" defaultValue={search} /></label>
      <label>Categoría<select name="categoria" defaultValue={category}><option value="">Todas</option>{categories.map(value => <option key={value}>{value}</option>)}</select></label><button className="button secondary"><Search size={16} /> Buscar</button></form>
    {active && <section className="panel form-panel preview"><h2>{active.title}</h2><p>{active.description}</p>
      {demo ? <p className="notice">Vista de ejemplo. El archivo protegido estará disponible cuando se conecte el almacenamiento privado.</p> : videos ?
        <video controls preload="none" src={'/media/' + active.id} aria-label={active.title} /> :
        <><iframe title={'Vista previa de ' + active.title} src={'/media/' + active.id} /><a className="button secondary" href={'/media/' + active.id + '?descargar'}><ArrowDownToLine size={16} /> Descargar PDF</a></>}
    </section>}
    <div className={videos ? 'library-grid' : 'stack'}>{filtered.map(item => <article className={'panel resource ' + (videos ? '' : 'document')} key={item.id}>
      {videos ? <div className="thumbnail">{item.image && <img src={item.image} alt="" />}<span className="play"><Play size={20} /></span></div> : <span className="iconbox cyan"><FileText size={23} /></span>}
      <div className="resource-copy"><span className="eyebrow">{item.category}</span><h2>{item.title}</h2><p>{item.description}</p>
        <Link className="inline-link" href={itemLink(item.id)} aria-label={(videos ? 'Ver video: ' : 'Vista previa: ') + item.title}>{videos ? 'Ver video' : 'Vista previa'} <ArrowRight size={16} /></Link></div>
    </article>)}</div>
    {!filtered.length && <p className="panel empty">No se encontraron recursos con estos filtros.</p>}
  </>
}

export function Licenses({ licenses }: { licenses: License[] }) {
  const current = currentLicense(licenses)
  return <><Heading title="Mi licencia" description="Consulta el estado y las fechas de tu licencia de instructor." />
    {current ? <section className="panel form-panel"><div className="section-top"><h2>{current.type}</h2><StatusTag status={licenseStatus(current)} /></div><dl className="date-grid"><div><dt>Fecha de inicio</dt><dd>{dateLabel(current.starts)}</dd></div><div><dt>Fecha de vencimiento</dt><dd>{dateLabel(current.expires)}</dd></div></dl><LicenseMeter license={current} /></section> : <p className="panel empty">Aún no tienes una licencia asignada.</p>}
    <section className="panel form-panel spaced"><h2>Historial de licencias y renovaciones</h2>{licenses.length ? <ul className="history">{licenses.map(item => <li key={item.id}><strong>{item.type}</strong><span>{dateLabel(item.starts)} al {dateLabel(item.expires)}</span><StatusTag status={licenseStatus(item)} /></li>)}</ul> : <p>No hay registros.</p>}</section>
    <section className="panel form-panel spaced"><h2>Renovación</h2><p>Consulta con el equipo XDAW los requisitos y pasos aplicables a tu caso.</p><a className="inline-link" href="mailto:contacto@xdaw.cl">Contactar al equipo <ArrowUpRight size={16} /></a></section></>
}
