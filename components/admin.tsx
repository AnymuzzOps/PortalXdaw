import { manageLicense } from '../app/issuance'
import { IssuedDocuments } from './issued-documents'
import { accessFields, type Access, type Level } from '../lib/levels'
import { LevelMatrix } from './level-matrix'
import { InstructorImport, PasswordControl } from './instructor-import'
import Form from 'next/form'
import Link from './portal-link'
import { SaveButton } from './submit'
import { ArrowUpRight, Search, Users, ShieldCheck, FolderOpen, KeyRound, Globe, Wallet } from 'lucide-react'
import { deleteContent, manageContent, manageProfile } from '../app/actions'
import { dateLabel, licenseStatus, type License } from '../lib/demo'
import { Heading } from './shell'
import { StatusTag, type Resource } from './portal'

const sectionIcons = { administradores: ShieldCheck, instructores: Users, licencias: ShieldCheck, contenido: FolderOpen, permisos: KeyRound, directorio: Globe, pagos: Wallet }

export const sections = [
  ['instructores', 'Instructores', 'Aprobación, estado de cuenta y edición básica.'],
  ['administradores', 'Administradores', 'Administración principal y cuentas secundarias.'],
  ['licencias', 'Licencias', 'Asignación, certificados, emisión de PDF y vigencia.'],
  ['contenido', 'Contenido', 'Videos, documentos y permisos de acceso.'],
  ['permisos', 'Permisos', 'Niveles, accesos y roles de cuenta.'],
  ['directorio', 'Directorio público', 'Revisión y aprobación de perfiles.'],
  ['pagos', 'Pagos', 'Espacio reservado para la gestión administrativa.'],
] as const
export type Member = Partial<Access> & { username?: string; level_id?: number; email?: string; id: string; revision?: string; name: string; status: string; role: string; publication: string; city?: string; region?: string; specialties?: string; venue?: string; bio?: string; social?: string; social_2?: string; social_3?: string; photo?: string }
type AdminLicense = License & { instructor_id: string }
type AdminResource = Resource & { audience?: string; is_exclusive?: boolean }
const statuses: Record<string, string> = { pending: 'Pendiente', active: 'Activa', suspended: 'Suspendida', admin: 'Administrador', instructor: 'Instructor', private: 'Privado', requested: 'En revisión', published: 'Publicado', video: 'Video', document: 'Documento', licensed: 'Licencia vigente' }

function Options({ values }: { values: string[] }) {
  return <>{values.map(value => <option key={value} value={value}>{statuses[value] || value}</option>)}</>
}

function MemberForm({ row, demo, levels, section, owner }: { owner?: boolean; section?: string; levels: Level[]; row: Member; demo: boolean }) {
  return <form action={demo ? undefined : manageProfile}><input type="hidden" name="id" value={row.id} /><input type="hidden" name="revision" value={row.revision || ''} />
    <input type="hidden" name="section" value={section} />
    <fieldset disabled={demo} className="fields"><label>Nombre<input name="name" required defaultValue={row.name} /></label>
      <label>Estado<select name="status" defaultValue={row.status}><Options values={['pending','active','suspended']} /></select></label>
      {owner || demo ? <label>Rol<select name="role" defaultValue={row.role}><Options values={['instructor','admin']} /></select></label> : <input type="hidden" name="role" value={row.role} />}
      {row.role === 'admin' && <input type="hidden" name="level_id" value={row.level_id} />}
      {!demo && row.role !== 'admin' && <label>Nivel de instructor<select name="level_id" defaultValue={row.level_id} required>
        {levels.map(level => <option key={level.id} value={level.id}>{level.name}</option>)}
      </select></label>}
      <label>Directorio<select name="publication" defaultValue={row.publication}><Options values={['private','requested','published']} /></select></label>
      {row.role === 'instructor' && row.can_video !== undefined && <fieldset className="wide stack">
        <legend>Permisos de acceso</legend>
        <input type="hidden" name="edit_access" value="yes" />
        {accessFields.map(([key, label]) => <label className="check" key={key}>
          <input type="checkbox" name={key} defaultChecked={row[key]} /> {label}
        </label>)}
        <small>Los exclusivos requieren también el permiso del formato y la licencia cuando corresponda.</small>
      </fieldset>}
      <label className="check wide"><input type="checkbox" name="confirm" required /> Confirmar cambios de cuenta</label>
      <SaveButton>Guardar cuenta</SaveButton>
    </fieldset></form>
}

function LicenseForm({ row, members, demo }: { row?: AdminLicense; members: Member[]; demo: boolean }) {
  return <form action={demo ? undefined : manageLicense}><input type="hidden" name="id" value={row?.id || ''} />
    <fieldset disabled={demo} className="fields"><label>Instructor<select name="instructor_id" required defaultValue={row?.instructor_id || ''}><option value="">Selecciona</option>{members.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
      <label>Tipo<input name="type" required defaultValue={row?.type} /></label><label>Inicio<input type="date" name="starts" required defaultValue={row?.starts} /></label>
      <label>Vencimiento<input type="date" name="expires" required defaultValue={row?.expires} /></label>
      <label className="check wide"><input type="checkbox" name="enabled" defaultChecked={row?.enabled ?? true} /> Licencia activa</label>
      {!demo && <small className="wide">Al guardar una licencia habilitada y no vencida se genera su PDF. Si cambias sus datos o la desactivas, el PDF anterior quedará revocado.</small>}
      <SaveButton>{row ? 'Guardar licencia' : 'Asignar licencia'}</SaveButton></fieldset></form>
}

function ContentForm({ row, demo }: { row?: AdminResource; demo: boolean }) {
  return <><form action={demo ? undefined : manageContent}><input type="hidden" name="id" value={row?.id || ''} />
    <fieldset disabled={demo} className="fields"><label>Título<input name="title" required defaultValue={row?.title} /></label>
      <label>Categoría<input name="category" required defaultValue={row?.category} /></label>
      <label>Formato<select name="kind" defaultValue={row?.kind || 'video'}><Options values={['video','document']} /></select></label>
      <label>Permisos<select name="audience" defaultValue={row?.audience || 'active'}><option value="active">Cuentas activas</option><option value="licensed">Licencia vigente</option><option value="admin">Administración</option></select></label>
      <label className="check wide"><input name="is_exclusive" type="checkbox" defaultChecked={row?.is_exclusive} /> Recurso exclusivo</label>
      <label className="wide">Descripción<textarea name="description" defaultValue={row?.description} /></label>
      <label className="wide">{row ? 'Reemplazar archivo' : 'Archivo'} (PDF, MP4 o WebM, hasta 20 MB)<input type="file" name="file" accept=".pdf,.mp4,.webm" required={!row} /></label>
      <SaveButton>Guardar recurso</SaveButton>
    </fieldset></form>
    {row && <form action={demo ? undefined : deleteContent} className="spaced"><input type="hidden" name="id" value={row.id} /><fieldset disabled={demo} className="fields">
      <label className="check wide"><input type="checkbox" name="confirm" required /> Confirmar eliminación del recurso</label><SaveButton secondary>Eliminar recurso</SaveButton>
    </fieldset></form>}</>
}

export function Admin({ emissions, owner, levels, base, section, members, licenses, resources, search, filter }: {
  emissions?: string; owner?: boolean; levels: Level[]; base: string; section?: string; members: Member[]; licenses: AdminLicense[]; resources: AdminResource[]; search: string; filter: string
}) {
  const demo = base === '/demo'
  const matches = (value: string) => value.toLocaleLowerCase('es').includes(search.toLocaleLowerCase('es'))
  const administrators = section === 'administradores'
  const memberRows = members.filter(m => (administrators ? m.role === 'admin' : section === 'permisos' || m.role === 'instructor') && matches([m.name,m.username,m.email,levels.find(l => l.id === m.level_id)?.name].join(' ')) && (!filter || [m.status,m.role,m.publication].includes(filter)))
  const licenseRows = licenses.filter(l => matches(l.type + ' ' + (members.find(m => m.id === l.instructor_id)?.name || '')) && (!filter || licenseStatus(l) === filter))
  const items = resources.filter(r => matches(r.title + ' ' + r.category) && (!filter || r.kind === filter))
  const people = ['administradores','instructores','permisos','directorio'].includes(section || '')
  const options = administrators || section === 'instructores' ? ['pending','active','suspended'] : section === 'permisos' ? ['admin','instructor'] : section === 'directorio' ? ['private','requested','published'] : section === 'licencias' ? ['Vigente','Próxima a vencer','Vencida','Inactiva','Programada'] : ['video','document']
  const title = sections.find(([slug]) => slug === section)
  return <><Heading title={title?.[1] || 'Administración'} description={title?.[2] || 'Gestiona el portal de instructores XDAW.'} />
    <nav className="tabs" aria-label="Administración"><Link href={base + '/admin'} aria-current={!section ? 'page' : undefined}>Resumen</Link>{sections.map(([slug,label]) => <Link key={slug} href={base + '/admin/' + slug} aria-current={section === slug ? 'page' : undefined}>{label}</Link>)}</nav>
    {demo && <p className="notice">Panel de demostración con registros de ejemplo. Los cambios requieren una sesión administrativa.</p>}
    {!section ? <div className="library-grid">{sections.map(([slug,label,description]) => {
      const Icon = sectionIcons[slug]
      return <Link className="panel admin-tile" key={slug} href={base + '/admin/' + slug}><div className="card-top"><span className="iconbox"><Icon /></span><ArrowUpRight size={20} /></div><h2>{label}</h2><p>{description}</p></Link>
    })}</div> : section === 'pagos' ? <p className="panel empty">No hay operaciones de pago configuradas.</p> : <>
      {!demo && section === 'instructores' && <InstructorImport configured={Boolean(process.env.SUPABASE_SECRET_KEY)}
        levels={levels.map(({ id, name }) => ({ id, name }))} />}
      {owner && administrators && <details className="panel form-panel"><summary>Nuevo administrador</summary><PasswordControl /></details>}
      {!demo && section === 'permisos' && <LevelMatrix levels={levels} key={levels.map(l => l.revision).join()} />}
      <Form action="" className="filters"><label>Buscar<input name="q" type="search" defaultValue={search} /></label><label>Filtrar<select name="filtro" defaultValue={filter}><option value="">Todos</option><Options values={options} /></select></label><button className="button secondary"><Search size={16} /> Buscar</button></Form>
      {section === 'licencias' && <details className="panel form-panel"><summary>Asignar licencia</summary><LicenseForm members={members} demo={demo} /></details>}
      {!demo && section === 'licencias' && <IssuedDocuments members={members} licenses={licenses} offset={emissions} />}
      {section === 'contenido' && <details className="panel form-panel"><summary>Subir recurso</summary><ContentForm demo={demo} /></details>}
      <div className="panel table-wrap spaced" tabIndex={0} role="region" aria-label="Resultados administrativos"><table><thead><tr><th scope="col">{administrators ? 'Administrador' : people ? 'Instructor' : section === 'licencias' ? 'Licencia' : 'Recurso'}</th><th scope="col">{section === 'permisos' ? 'Rol y permisos de acceso' : 'Estado o categoría'}</th><th scope="col">Acciones</th></tr></thead><tbody>
        {people && memberRows.map(row => <tr key={row.id}><th scope="row">{row.name}{row.username && <small>{row.username}</small>}{row.email && !row.email.endsWith('@login.xdaw.invalid') && <small>{row.email}</small>}
          <small>{row.role === 'admin' ? (row.username === 'ANYMUZZ' ? 'Principal' : 'Secundario') : levels.find(l => l.id === row.level_id)?.name}</small></th><td>{section === 'permisos' ? <>{statuses[row.role]}
          {row.role === 'instructor' && !demo && <small>{accessFields.filter(([key]) => row[key]).map(([, label]) => label).join(' · ') || 'Sin permisos'}</small>}</> : section === 'directorio'
          ? <StatusTag status={row.publication}>{statuses[row.publication]}</StatusTag>
          : <StatusTag status={row.status}>{statuses[row.status]}</StatusTag>}</td><td>{row.role === 'admin' && (!owner || row.username === 'ANYMUZZ') ? <span>Solo lectura</span> : <details><summary>Revisar</summary>
          {section === 'directorio' && <div className="directory-review">{row.photo && <a href={row.photo} rel="noreferrer">Ver fotografía</a>}<p>{[row.city,row.region,row.specialties,row.venue].filter(Boolean).join(' · ')}</p>{row.bio && <p>{row.bio}</p>}{[row.social, row.social_2, row.social_3].map((link, index) => link &&
            <p key={index}><a href={link} rel="noreferrer">Red social {index + 1} · {link}</a></p>)}</div>}
          <MemberForm owner={owner} section={section} key={row.revision} levels={levels} row={row} demo={demo} />
          {!demo && (administrators || section === 'instructores') && row.revision && row.username !== 'ANYMUZZ' &&
            (row.role === 'instructor' || owner) &&
            <PasswordControl target={{ id: row.id, revision: row.revision }} />}
          </details>}</td></tr>)}
        {section === 'licencias' && licenseRows.map(row => <tr key={row.id}><th scope="row">{row.type}<small>{members.find(m => m.id === row.instructor_id)?.name}</small></th><td><StatusTag status={licenseStatus(row)} /><small>Vence el {dateLabel(row.expires)}</small></td><td><details><summary>Editar</summary><LicenseForm row={row} members={members} demo={demo} /></details></td></tr>)}
        {section === 'contenido' && items.map(row => <tr key={row.id}><th scope="row">{row.title}</th><td>{row.category}{row.is_exclusive && <small>Exclusivo</small>}</td><td><details><summary>Editar</summary><ContentForm row={row} demo={demo} /></details></td></tr>)}
        {!(people ? memberRows.length : section === 'licencias' ? licenseRows.length : items.length) && <tr><td colSpan={3}>No se encontraron registros.</td></tr>}
      </tbody></table></div>
    </>}
  </>
}
