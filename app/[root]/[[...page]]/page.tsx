import { Payments } from '../../../components/payments'
import { IssuedDocuments } from '../../../components/issued-documents'
import { Statistics } from '../../../components/statistics'
import { Reservations } from '../../../components/reservations'
import { Classes } from '../../../components/classes'
import { permits } from '../../../lib/levels'
import { preload } from 'react-dom'
import { notFound } from 'next/navigation'
import { Access, type AccessMode } from '../../../components/access'
import { Admin, sections, type Member } from '../../../components/admin'
import { Dashboard, Library, Licenses, ProfilePage } from '../../../components/portal'
import { QueryError } from '../../../components/query-error'
import { database, requireAccount } from '../../../lib/db'
import { demoLicenses, demoProfile, demoResources, currentLicense } from '../../../lib/demo'

type Query = Record<string, string | string[] | undefined>
const accessModes = ['acceso','registro','recuperar','restablecer','denegado']
const pages = ['pagos','estadisticas','reservas','clases','perfil','videos','documentos','licencias','admin']
const demoMembers = [
  { ...demoProfile, id: 'demo', role: 'instructor' },
  { id: 'demo2', name: 'Martina Reyes', role: 'instructor', status: 'pending', publication: 'private' },
]

export default async function Page({ params, searchParams }: { params: Promise<{ root: string; page?: string[] }>; searchParams: Promise<Query> }) {
  const [segments, query] = await Promise.all([params, searchParams])
  const { root } = segments
  const [page, section, ...extra] = segments.page || []
  const param = (key: string) => typeof query[key] === 'string' ? query[key].slice(0, 240) : ''
  const configured = Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
  if (accessModes.includes(root) && !page) {
    const db = root === 'restablecer' ? await database() : null
    const ready = configured && (root !== 'restablecer' || Boolean((await db?.auth.getUser())?.data.user))
    return <Access mode={root as AccessMode | 'denegado'} ready={ready} message={param('mensaje')} />
  }
  if (!['demo','portal'].includes(root) || (page && !pages.includes(page)) || extra.length ||
    (section && (page !== 'admin' || !sections.some(([slug]) => slug === section)))) notFound()
  const demo = root === 'demo'
  const base = demo ? '/demo' : '/portal'
  if (!demo && !page) preload('/brand/comunidad.webp', { as: 'image', fetchPriority: 'high' })
  const session = demo ? null : await requireAccount(page === 'admin', !page || page === 'licencias')
  const profile = session?.profile || demoProfile
  if ((page === 'reservas' || page === 'estadisticas') && !session?.profile.reservations_enabled) notFound()
  if (page === 'clases' && (!session || !('can_publish_classes' in profile))) notFound()
  if (page === 'pagos' && session?.profile.role !== 'instructor') notFound()
  const db = session?.db
  const kind = page === 'videos' ? 'video' : page === 'documentos' ? 'document' : null
  if (session && kind && !permits(profile, kind)) {
    return <section className="panel form-panel"><h1>{kind === 'video' ? 'Biblioteca audiovisual' : 'Biblioteca documental'}</h1>
      <p role="status">Tu cuenta no tiene acceso a esta sección.</p></section>
  }
  const [licenseResult, resourceResult, memberResult, levelResult] = await Promise.all([
    db && section === 'licencias'
      ? db.from('licenses').select('*').order('expires', { ascending: false })
      : session?.licenseResult,
    db && (page === 'videos' || page === 'documentos' || section === 'contenido') ?
      db.from('resources').select('id,kind,title,category,description,audience,is_exclusive').order('title') : null,
    db && section && ['administradores','instructores','licencias','directorio','permisos'].includes(section) ?
      (['administradores','instructores','permisos'].includes(section) ? db.rpc('admin_members_with_access') :
        db.from('profiles').select('id,revision,name,role,status,publication,level_id,city,region,specialties,venue,bio,photo,social,social_2,social_3').order('name')) : null,
    db && section && ['administradores','instructores','permisos','directorio'].includes(section) ?
      db.from('instructor_levels').select('id,name,description,revision').order('id') : null,
  ])
  // A failed request is not an empty library or an account without a license.
  if (licenseResult?.error || resourceResult?.error || memberResult?.error || levelResult?.error || (levelResult && levelResult.data?.length !== 5)) return <QueryError />
  const licenses = demo ? demoLicenses.map(license => ({ ...license, instructor_id: 'demo' })) : licenseResult?.data || []
  const resources = demo ? demoResources : (resourceResult?.data || []).filter(item =>
    (!kind || item.kind === kind) && permits(profile, item.kind, item.is_exclusive))
  const members: Member[] = demo ? demoMembers : memberResult?.data || []
  return <>
    {param('mensaje') && <p role="status" className="notice">{param('mensaje')}</p>}
    {!page && <Dashboard profile={profile} license={currentLicense(licenses)} base={base} />}
    {page === 'pagos' && session && <Payments session={session} param={param} />}
    {page === 'estadisticas' && session && <Statistics session={session} />}
    {page === 'reservas' && session && <Reservations session={session} param={key => typeof query[key] === 'string' ? query[key].slice(0,254) : ''} />}
    {page === 'clases' && session && <Classes session={session} param={param} />}
    {page === 'perfil' && <ProfilePage profile={profile} demo={demo} email={session?.user.email} />}
    {(page === 'videos' || page === 'documentos') && <Library resources={resources} kind={page === 'videos' ? 'video' : 'document'} search={param('q')} category={param('categoria')} selected={param('recurso')} demo={demo} />}
    {demo && page === 'licencias' && <Licenses licenses={licenses} />}
    {!demo && page === 'licencias' && <IssuedDocuments licenses={licenses} offset={param('emisiones')} />}
    {page === 'admin' && <Admin payments={section === 'pagos' && session && <Payments session={session} param={param} />} view={param('vista')} owner={session?.profile.username === 'ANYMUZZ'} levels={levelResult?.data || []} base={base} section={section} members={members} licenses={licenses} resources={resources} search={param('q')} filter={param('filtro')} />}
  </>
}
