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
const pages = ['perfil','videos','documentos','licencias','admin']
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
  const db = session?.db
  const [licenseResult, resourceResult, memberResult] = await Promise.all([
    db && section === 'licencias'
      ? db.from('licenses').select('*').order('expires', { ascending: false })
      : session?.licenseResult,
    db && (page === 'videos' || page === 'documentos' || section === 'contenido') ?
      db.from('resources').select('id,kind,title,category,description,audience').order('title') : null,
    db && section && ['instructores','licencias','directorio','permisos'].includes(section) ?
      db.from('profiles').select('id,revision,name,role,status,publication,city,region,specialties,venue,bio,photo,social').order('name') : null,
  ])
  // A failed request is not an empty library or an account without a license.
  if (licenseResult?.error || resourceResult?.error || memberResult?.error) return <QueryError />
  const licenses = demo ? demoLicenses.map(license => ({ ...license, instructor_id: 'demo' })) : licenseResult?.data || []
  const resources = demo ? demoResources : resourceResult?.data || []
  const members: Member[] = demo ? demoMembers : memberResult?.data || []
  return <>
    {param('mensaje') && <p role="status" className="notice">{param('mensaje')}</p>}
    {!page && <Dashboard profile={profile} license={currentLicense(licenses)} base={base} />}
    {page === 'perfil' && <ProfilePage profile={profile} demo={demo} email={session?.user.email} />}
    {(page === 'videos' || page === 'documentos') && <Library resources={resources} kind={page === 'videos' ? 'video' : 'document'} search={param('q')} category={param('categoria')} selected={param('recurso')} demo={demo} />}
    {page === 'licencias' && <Licenses licenses={licenses} />}
    {page === 'admin' && <Admin base={base} section={section} members={members} licenses={licenses} resources={resources} search={param('q')} filter={param('filtro')} />}
  </>
}
