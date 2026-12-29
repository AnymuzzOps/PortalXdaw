'use client'

import { useEffect, useRef, useState } from 'react'
import { Download, Ellipsis, Eye, History, Pencil, Plus, X } from 'lucide-react'
import { issueDocument, manageLicense, revokeDocument } from '../app/issuance'
import { type License } from '../lib/demo'
import { SaveButton } from './submit'
import styles from './license-desk.module.css'

export type Emission = {
  id:string; kind:'certificate'|'license'; holder:string; level_name:string
  issued:string; expires:string; revoked_at:string|null; license_id:string|null
}
type Assignment = License & { instructor_id:string; status:string }
type Props = {
  demo:boolean; today:string; documents:Emission[]; licenses:Assignment[]
  members:{ id:string; name:string; status:string; role:string }[]
  initialCertificates:boolean; initialSearch:string; initialFilter:string
}
type Row = {
  id:string; name:string; title:string; status:string; start:string; end:string
  license?:Assignment; pdf?:Emission; history:Emission[]
}
type Panel = { mode:'assign'|'certificate' } | { mode:'edit'|'options'|'history'|'revoke'; row:Row }
const titles = { assign:'Asignar licencia', certificate:'Emitir certificado', edit:'Editar licencia',
  options:'Más acciones', history:'Historial', revoke:'Confirmar revocación' }
const date = (value:string) => value.split('-').reverse().join('/')
const normalize = (text:string) => text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim()
const size = 15

function DocumentActions({ pdf }: { pdf:Emission }) {
  const url = '/portal/emisiones/'+pdf.id
  return <>
    <a href={url} target="_blank" rel="noopener"><Eye size={16} aria-hidden="true" />Ver PDF</a>
    <a href={url+'?descargar'} download><Download size={16} aria-hidden="true" />Descargar</a>
  </>
}

export function LicenseDesk({ demo,today,documents,licenses,members,initialCertificates,initialSearch,initialFilter }:Props) {
  const [certificates,setCertificates] = useState(initialCertificates)
  const [search,setSearch] = useState(initialSearch)
  const [filter,setFilter] = useState(initialFilter)
  const [page,setPage] = useState(0)
  const [panel,setPanel] = useState<Panel|null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const names = new Map(members.map(m => [m.id,m.name]))
  const versions = new Map<string,Emission[]>()
  const certs:Row[] = []
  for (const doc of documents) {
    if (doc.license_id) {
      const list = versions.get(doc.license_id) || []
      list.push(doc)
      versions.set(doc.license_id,list)
    } else if (doc.kind === 'certificate') {
      certs.push({ id:doc.id,name:doc.holder,title:doc.level_name,start:doc.issued,end:doc.expires,
        status:doc.revoked_at ? 'Revocado' : doc.expires<today ? 'Vencido' : 'Vigente',
        pdf:doc.revoked_at ? undefined : doc,history:[doc] })
    }
  }
  const rows:Row[] = certificates ? certs : licenses.map(license => {
    const history = versions.get(license.id) || []
    return { id:license.id, name:names.get(license.instructor_id) || 'Sin titular visible', title:license.type,
      status:!license.enabled && history[0]?.revoked_at ? 'Revocada' : license.status,
      start:license.starts,end:license.expires,license,history,pdf:history.find(doc => !doc.revoked_at) }
  })
  const term = normalize(search)
  const matches = rows.filter(r => (!filter || r.status===filter) && normalize([r.name,r.title,r.id].join(' ')).includes(term))
  const current = Math.min(page, Math.max(0,Math.ceil(matches.length/size)-1))
  const selected = panel && 'row' in panel ? panel.row : undefined
  const editing = selected?.license
  const isCertificate = panel?.mode === 'certificate'
  const options = certificates ? ['Vigente','Vencido','Revocado'] :
    ['Vigente','Próxima a vencer','Programada','Vencida','Inactiva','Revocada']

  function switchTab(value:boolean) {
    setCertificates(value)
    setSearch('')
    setFilter('')
    setPage(0)
  }
  useEffect(() => {
    const el = dialog.current
    if (panel && el) {
      if (!el.open) el.showModal()
      el.scrollTop = 0
      el.querySelector<HTMLElement>('h2')?.focus()
    } else el?.close()
  },[panel])

  async function submit(form:FormData) {
    if (!panel || demo) return
    if (panel.mode === 'assign' || panel.mode === 'certificate') switchTab(panel.mode === 'certificate')
    try {
      if (panel.mode === 'revoke') await revokeDocument(form)
      else if (panel.mode === 'certificate') await issueDocument(form)
      else if (panel.mode === 'assign' || panel.mode === 'edit') await manageLicense(form)
    } finally {
      setPanel(null)
    }
  }

  return <section className={styles.desk} aria-label="Gestión de licencias y certificados">
    <div className={styles.header}>
      <div className={styles.tabs}>
        {[false,true].map(value => <button key={String(value)} type="button" aria-pressed={value===certificates}
          onClick={() => switchTab(value)}>{value ? 'Certificados' : 'Licencias'} <span>{value ? certs.length : licenses.length}</span></button>)}
      </div>
      <div className={styles.buttons}>
        <button className="button primary" disabled={demo} onClick={() => setPanel({mode:'assign'})}><Plus size={16} aria-hidden="true" />Asignar licencia</button>
        <button className="button secondary" disabled={demo} onClick={() => setPanel({mode:'certificate'})}><Plus size={16} aria-hidden="true" />Emitir certificado</button>
      </div>
    </div>
    <div className={'panel '+styles.results}>
      <div className={styles.filters}>
        <input type="search" aria-label="Buscar documentos" placeholder={certificates ? 'Buscar por nombre o nivel' : 'Buscar por nombre o tipo'}
          value={search} onChange={e => {setSearch(e.target.value);setPage(0)}} />
        <select aria-label="Estado" value={filter} onChange={e => {setFilter(e.target.value);setPage(0)}}>
          <option value="">Todos los estados</option>{options.map(o => <option key={o}>{o}</option>)}
        </select>
      </div>
      <table aria-label={certificates ? 'Certificados' : 'Licencias'}>
        <thead><tr><th>Titular</th><th>{certificates ? 'Emisión' : 'Inicio'} / Vencimiento</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{matches.slice(current*size,current*size+size).map(row =>
          <tr key={row.id}>
            <th scope="row">{row.name}<small>{row.title}</small></th>
            <td>{date(row.start)} – {date(row.end)}</td>
            <td><span className={'tag '+(row.status==='Vigente' ? 'success' : row.status.startsWith('Revoc') ? 'red' :
              ['Programada','Próxima a vencer'].includes(row.status) ? 'mustard' : 'neutral')}>{row.status}</span></td>
            <td><div className={styles.actions}>
              {row.pdf && <DocumentActions pdf={row.pdf} />}
              {row.license && <button disabled={demo} onClick={() => setPanel({mode:'edit',row})}><Pencil size={15} aria-hidden="true" />Editar</button>}
              <button aria-haspopup="dialog" aria-label={'Más acciones para '+row.name} onClick={() => setPanel({mode:'options',row})}><Ellipsis size={20} /></button>
            </div></td>
          </tr>)}</tbody>
      </table>
      {!matches.length && <p className="empty" role="status">{rows.length ? 'Sin coincidencias. Revisa la búsqueda o el estado.' : 'Todavía no hay registros.'}</p>}
      <div className={styles.pages}>
        <span role="status">{matches.length ? current*size+1+'–'+Math.min((current+1)*size,matches.length)+' de '+matches.length : '0 resultados'}</span>
        {matches.length>size && <>
          <button disabled={!current} onClick={() => setPage(current-1)}>Anterior</button>
          <button disabled={(current+1)*size>=matches.length} onClick={() => setPage(current+1)}>Siguiente</button>
        </>}
      </div>
    </div>
    <dialog ref={dialog} className={styles.drawer} aria-labelledby="document-heading"
      onCancel={() => setPanel(null)} onClick={e => {if (e.target===dialog.current) setPanel(null)}}>
      {panel && <div key={panel.mode} className={styles.inner}>
        <div className="section-top">
          <h2 id="document-heading" tabIndex={-1}>{titles[panel.mode]}</h2>
          <button aria-label="Cerrar panel" onClick={() => setPanel(null)}><X size={20} /></button>
        </div>
        {selected && <p>{selected.name} · {selected.title}<br />{date(selected.start)} – {date(selected.end)}</p>}
        {panel.mode==='options' && <div className="stack">
          <button className="button secondary" onClick={() => setPanel({...panel,mode:'history'})}><History size={16} />Historial</button>
          {panel.row.pdf && <button className={styles.danger} onClick={() => setPanel({...panel,mode:'revoke'})}>
            Revocar {panel.row.license ? 'licencia' : 'certificado'}</button>}
        </div>}
        {panel.mode==='history' && <>
          {!panel.row.history.length && <p>Este registro no tiene emisiones anteriores.</p>}
          {panel.row.history.map(doc => <article className="issued-record" key={doc.id}>
            <strong>{doc.holder} · {doc.level_name}</strong>
            <p>Emisión · {date(doc.issued)}<br />Vencimiento · {date(doc.expires)}</p>
            {doc.revoked_at ? <p>Revocación · {new Date(doc.revoked_at).toLocaleDateString('es-CL',{timeZone:'America/Santiago'})}</p> :
              <div className={styles.actions}><DocumentActions pdf={doc} /></div>}
          </article>)}
        </>}
        {panel.mode==='revoke' && panel.row.pdf && <form action={submit} className="stack">
          <input type="hidden" name="id" value={panel.row.pdf.id} />
          <label className="check"><input type="checkbox" name="confirm" required />
            {editing ? 'Confirmo que se desactivará esta licencia y se revocará su PDF.' : 'Confirmo que se revocará este certificado.'}</label>
          <SaveButton>Confirmar revocación</SaveButton>
        </form>}
        {(panel.mode==='edit' || panel.mode==='assign' || isCertificate) && <form action={submit} className="stack">
          <label>Instructor<select name={isCertificate ? 'instructor' : 'instructor_id'} required defaultValue={editing?.instructor_id || ''}>
            <option value="">Selecciona</option>
            {members.filter(m => !isCertificate || (m.status==='active' && m.role==='instructor')).map(m =>
              <option value={m.id} key={m.id}>{m.name} · {m.id.slice(0,8)}</option>)}
          </select></label>
          {isCertificate ? <input type="hidden" name="kind" value="certificate" /> : <>
            <input type="hidden" name="id" value={editing?.id || ''} />
            <label>Tipo<input name="type" required maxLength={100} defaultValue={editing?.type} /></label>
            <label>Inicio<input name="starts" type="date" required defaultValue={editing?.starts} /></label>
          </>}
          <label>Vencimiento<input name="expires" type="date" required min={isCertificate ? today : undefined} defaultValue={editing?.expires} /></label>
          {isCertificate ? <>
            <p>Emisión del {date(today)} con el nombre y nivel actuales del instructor.</p>
            <label className="check"><input type="checkbox" name="confirm" required />Confirmo la acreditación y los datos del certificado.</label>
          </> : <>
            <label className="check"><input type="checkbox" name="enabled" defaultChecked={editing?.enabled ?? true} />Licencia activa</label>
            <small>Al guardar una licencia habilitada y no vencida se genera su PDF. Cambiar sus datos o desactivarla revoca el PDF anterior.</small>
          </>}
          <SaveButton>{isCertificate ? 'Emitir certificado PDF' : editing ? 'Guardar licencia' : 'Asignar licencia'}</SaveButton>
        </form>}
      </div>}
    </dialog>
  </section>
}
