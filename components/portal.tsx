import { PdfLinks } from './pdf-links'
import Form from 'next/form'
import Link from './portal-link'
import { SaveButton } from './submit'
import { ArrowDownToLine, ArrowRight, ArrowUpRight, BookOpen, CalendarDays, CalendarCheck, CircleCheck, Clapperboard, FileText, Megaphone, Play, Search, ShieldCheck } from 'lucide-react'
import { currentLicense, dateLabel, licenseStatus, licenseValidity, type License } from '../lib/demo'
import { saveProfile } from '../app/actions'
import { Heading } from './shell'

export type Resource = { id: string; kind: string; title: string; category: string; description: string; image?: string }
export type Profile = { username?: string; level?: { name: string; description: string }; name: string; status: string; publication: string; phone: string; city: string; region: string; specialties: string; bio: string; venue: string; social: string; social_2?: string; social_3?: string; photo: string }

export function StatusTag({ status, children }: { status: string; children?: React.ReactNode }) {
  const tone = status === 'Vigente' ? 'turquoise' : ['active', 'published'].includes(status) ? 'success'
    : ['pending', 'requested', 'Programada', 'Próxima a vencer'].includes(status) ? 'mustard'
    : ['suspended', 'Vencida', 'Inactiva'].includes(status) ? 'red' : 'neutral'
  return <span className={'tag ' + tone}>{children ?? status}</span>
}

function LicenseMeter({ license, ring = false }: { license: License; ring?: boolean }) {
  const validity = licenseValidity(license)
  if (!validity) return null
  const { remaining, total } = validity
  const percent = Math.round(100 * remaining / total)
  if (ring) return <div className="ring">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="54" />
      <circle cx="60" cy="60" r="54" pathLength="100" strokeDasharray={100 * remaining / total + ' 100'} />
    </svg>
    <strong>{remaining}</strong>{remaining === 1 ? 'día restante' : 'días restantes'}
    <small>{percent}% de vigencia</small>
  </div>
  return <div className="period">
    <div>Vigencia restante del período <strong>{percent}%</strong></div>
    <meter className="validity" aria-label="Vigencia restante" min={0} max={total} value={remaining}
      aria-valuetext={remaining + ' de ' + total + ' días'} />
  </div>
}

function Identity({ profile }: { profile: Profile }) {
  return <div className="identity">
    {profile.photo ? <img className="avatar big" src={profile.photo} alt="" /> :
      <span className="avatar big" aria-hidden="true">{profile.name.split(' ').slice(0, 2).map(word => word[0]).join('')}</span>}
    <div><h2>{profile.name}</h2><p>{[profile.city, profile.region].filter(Boolean).join(' · ') || 'Cuenta XDAW'}</p></div>
  </div>
}

function Specialties({ profile }: { profile: Profile }) {
  const values = [...new Set(profile.specialties.split(/[,;·]/).map(value => value.trim()).filter(Boolean))]
  return values.length ? <div className="specialties">{values.map(value => <span className="tag neutral" key={value}>{value}</span>)}</div> : null
}

export function Dashboard({ profile, license, base }: { profile: Profile; license?: License; base: string }) {
  return <>
    <section className="hero">
      <div className="hero-copy"><div className="eyebrow"><span /> EXOTIC DANCE WORKOUT</div>
        <h1>Bienvenido a tu espacio <em>XDAW.</em></h1>
        <p>{profile.name}, aquí tienes tus recursos, novedades y la información de tu licencia.</p>
        <Link className="button primary" href={base + '/videos'}><Play size={17} fill="currentColor" /> Explorar videos</Link>
      </div>
    </section>
    <div className="overview">
      <Link className="panel license-panel" href={base + '/licencias'} aria-label="Ver mi licencia">
        <div className="card-top">
          <div className="identity"><span className="iconbox mustard"><ShieldCheck size={24} /></span>
            <div><h2>Licencia XDAW</h2><p>{license?.type || 'Aún no tienes una licencia asignada.'}</p></div>
          </div>
          <StatusTag status={license ? licenseStatus(license) : 'Sin licencia'} />
        </div>
        {license && <LicenseMeter license={license} />}
        <div className="license-bottom"><span><CalendarDays size={17} /> {license ? 'Vence el ' + dateLabel(license.expires) : 'Sin fecha de vencimiento'}</span><ArrowRight size={20} /></div>
      </Link>
      <section className="panel account-panel">
        <div className="card-top"><Identity profile={profile} /><StatusTag status={profile.status}><CircleCheck size={14} /> Cuenta activa</StatusTag></div>
        <Specialties profile={profile} />
        <Link className="inline-link" href={base + '/perfil'}>Editar mi perfil <ArrowRight size={17} /></Link>
      </section>
    </div>
    <section className="quick-section"><h2>Accesos rápidos y novedades</h2>
      <div className="split">
      <div className="quick-grid">
        <Link className="panel quick" href={base + '/videos'}><span className="iconbox red"><Clapperboard size={22} /></span><span><strong>Biblioteca audiovisual</strong><small>Videos exclusivos para instructores</small></span><ArrowUpRight size={18} /></Link>
        <Link className="panel quick" href={base + '/documentos'}><span className="iconbox turquoise"><FileText size={22} /></span><span><strong>Biblioteca documental</strong><small>Manuales, guías y material educativo</small></span><ArrowUpRight size={18} /></Link>
      </div>
      <section className="panel news"><span className="iconbox mustard"><Megaphone size={21} /></span><div><span className="eyebrow">Comunicado</span><h3>Novedades XDAW</h3><p>{base === '/demo' ? 'Ejemplo de comunicación: consulta el material de apoyo para planificar tus clases.' : 'No hay comunicados nuevos.'}</p></div></section>
      </div>
    </section>
  </>
}

const publicFields = [
  ['name', 'Nombre'], ['photo', 'URL HTTPS de la fotografía'], ['city', 'Ciudad'], ['region', 'Región'],
  ['specialties', 'Especialidades XDAW'], ['venue', 'Ubicación de clases'], ['social', 'Red social profesional (HTTPS)'],
  ['social_2', 'Segunda red social (HTTPS)'], ['social_3', 'Tercera red social (HTTPS)'],
] as const
const publication: Record<string, string> = { private: 'Privado', requested: 'En revisión', published: 'Publicado' }

export function ProfilePage({ profile, demo, email }: { profile: Profile; demo: boolean; email?: string }) {
  return <><Heading title="Mi perfil" description="Actualiza tu información y revisa el estado de tu perfil público." />
    <div className="profile-layout">
      <aside className="panel form-panel directory-card">
        <div className="section-top">Estado en directorio <StatusTag status={profile.publication}>{publication[profile.publication]}</StatusTag></div>
        <Identity profile={profile} />
        {profile.level && profile.level.name && <div>
          <span className="tag mustard">{profile.level.name}</span>
          {profile.level.description && <p>{profile.level.description}</p>}
        </div>}
        {profile.bio && <p>{profile.bio}</p>}
        <Specialties profile={profile} />
        {!demo && <Link className="button secondary" href="/restablecer">Cambiar mi contraseña</Link>}
      </aside>
    <form action={demo ? undefined : saveProfile} className="stack">
      <section className="panel form-panel"><div className="section-top"><h2>Datos para el directorio</h2></div>
        <p>Estos datos podrán aparecer en la web oficial después de la aprobación administrativa. Si modificas un perfil publicado, se ocultará hasta que se aprueben los cambios.</p>
        <fieldset disabled={demo} className="fields">
          {publicFields.map(([key, label]) => <label key={key}>{label}<input type={key === 'photo' || key.startsWith('social') ? 'url' : 'text'} name={key} defaultValue={profile[key]} required={key === 'name'} /></label>)}
          <label className="wide">Biografía profesional<textarea name="bio" rows={4} maxLength={1000} defaultValue={profile.bio} /></label>
          <label className="check wide"><input type="checkbox" name="publish" /> Solicitar publicación en el directorio</label>
        </fieldset>
      </section>
      <section className="panel form-panel"><h2>Contacto privado</h2><p>Información disponible para tu cuenta y la administración.</p>
        <fieldset disabled={demo} className="fields"> {profile.username && <label>Usuario<input value={profile.username} readOnly /></label>}{!email?.endsWith('@login.xdaw.invalid') && <label>Correo de acceso<input value={email || 'Sin correo demostrativo'} readOnly /></label>}<label>Teléfono<input type="tel" name="phone" defaultValue={profile.phone} maxLength={40} /></label></fieldset>
      </section>
      {demo ? <p className="muted">Perfil de ejemplo. La edición se habilita con una cuenta activa.</p> : <SaveButton>Guardar cambios</SaveButton>}
    </form></div></>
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
    <Form action="" className="filters panel"><label>Buscar<input name="q" type="search" placeholder="Título o descripción" defaultValue={search} /></label>
      <label>Categoría<select name="categoria" defaultValue={category}><option value="">Todas</option>{categories.map(value => <option key={value}>{value}</option>)}</select></label><button className="button primary"><Search size={16} /> Buscar</button></Form>
    {active && <section className="panel form-panel preview"><h2>{active.title}</h2><p>{active.description}</p>
      {demo ? <p className="notice">Vista de ejemplo. El archivo protegido estará disponible cuando se conecte el almacenamiento privado.</p> : videos ?
        <video controls preload="none" src={'/media/' + active.id} aria-label={active.title} /> :
        <><iframe title={'Vista previa de ' + active.title} src={'/media/' + active.id} /><a className="button secondary" href={'/media/' + active.id + '?descargar'}><ArrowDownToLine size={16} /> Descargar PDF</a></>}
    </section>}
    <div className={videos ? 'video-grid' : 'stack'}>{filtered.map(item => {
      const DocIcon = /manual/i.test(item.category) ? BookOpen : /guía|guia/i.test(item.category) ? CalendarCheck : FileText
      return <article className={'panel resource ' + (videos ? '' : 'document')} key={item.id}>
      {videos ? <div className="thumbnail">{item.image && <img loading="lazy" src={item.image} alt="" />}<span className="play"><Play size={20} /></span></div> : <span className={'iconbox ' + (DocIcon === BookOpen ? 'mustard' : DocIcon === CalendarCheck ? 'turquoise' : 'red')}><DocIcon size={26} /></span>}
      <div className="resource-copy"><span className="eyebrow">{item.category}{!videos && <small>PDF</small>}</span><h2>{item.title}</h2><p>{item.description}</p>
        <Link className="inline-link" href={itemLink(item.id)} aria-label={(videos ? 'Ver video: ' : 'Vista previa: ') + item.title}>{videos ? 'Ver video' : 'Vista previa'} <ArrowRight size={16} /></Link></div>
    </article>})}</div>
    {!filtered.length && <p className="panel empty">No se encontraron recursos con estos filtros.</p>}
  </>
}

export function Licenses({ licenses, pdfs }: { licenses: License[]; pdfs?: Map<string,string> }) {
  const current = currentLicense(licenses)
  const previous = licenses.filter(l => l.id !== current?.id)
  const links = (license: License) => {
    const id = pdfs?.get(license.id)
    return id && <PdfLinks id={id} />
  }
  return <><Heading title="Mi licencia" description="Consulta el estado y las fechas de tu licencia de instructor." />
    {current ? <section className="panel form-panel certificate"><div><div className="section-top"><h2>{current.type}</h2><StatusTag status={licenseStatus(current)} /></div><dl className="date-grid"><div><dt>Fecha de inicio</dt><dd>{dateLabel(current.starts)}</dd></div><div><dt>Fecha de vencimiento</dt><dd>{dateLabel(current.expires)}</dd></div></dl>{links(current)}</div><LicenseMeter ring license={current} /></section> : <p className="panel empty">Aún no tienes una licencia asignada.</p>}
    <div className={previous.length ? "split spaced" : "spaced"}>
    {previous.length > 0 && <section className="panel form-panel"><h2>Otras licencias y renovaciones</h2><ul className="history">{previous.map(item => <li key={item.id}><strong>{item.type}</strong><span>{dateLabel(item.starts)} al {dateLabel(item.expires)}</span><StatusTag status={licenseStatus(item)} />{links(item)}</li>)}</ul></section>}
    <section className="panel form-panel renewal"><span className="eyebrow">Gestión de renovación</span><h2>Renovación</h2><p>Consulta con el equipo XDAW los requisitos y pasos aplicables a tu caso.</p><a className="button primary" href="mailto:contacto@xdaw.cl">Contactar al equipo <ArrowUpRight size={16} /></a></section></div></>
}
