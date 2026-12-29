'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { Drawer } from './drawer'
import { PasswordField } from './password-field'
import { createAdministrator, provision, restartPassword } from '../app/passwords'
import { createInstructors, previewInstructors } from '../app/instructors'
import type { PreviewRow } from '../lib/instructors'
import type { Level } from '../lib/levels'

export function InstructorImport({ levels, configured }: { levels: Pick<Level, 'id' | 'name'>[]; configured: boolean }) {
  const [mode, setMode] = useState<'single' | 'csv' | null>(null)
  const router = useRouter()
  const [busy, start] = useTransition()
  const [rows, setRows] = useState<PreviewRow[]>([])
  const [message, setMessage] = useState('')
  const [completed, setCompleted] = useState(0)
  const [password, setPassword] = useState('')
  const [done, setDone] = useState(false)
  const errors = rows.filter(row => row.error).length
  function clear() {
    setPassword('')
    setRows([])
    setMessage('')
    setCompleted(0)
    setDone(false)
  }
  function preview(form: FormData) {
    clear()
    start(async () => {
      try {
        const result = await previewInstructors(form)
        setRows(result.rows)
        setMessage(result.error || '')
      } catch { setMessage('No se pudo validar. Comprueba la conexión y tu sesión.') }
    })
  }
  function submit() {
    start(async () => {
      const results = [...rows]
      let count = 0
      try {
        if (mode === 'single') {
          const { name, username, email, level_id } = rows[0]
          const result = await provision({ name, username, email, level_id }, true)
          if ('error' in result) setRows([{ ...rows[0], error: result.error }])
          else {
            setPassword(result.password)
            setCompleted(1)
          }
          return
        }
        for (let i = 0; i < rows.length; i += 5) {
          const batch = rows.slice(i, i + 5).map(({ name, email, level_id }) => ({ name, email, level_id }))
          const issues = await createInstructors(batch, true)
          if (issues.length !== batch.length) throw Error()
          issues.forEach((error, j) => { results[i+j] = { ...results[i+j], error } })
          count += batch.length
          setCompleted(count)
          setRows([...results])
        }
      } catch {
        setMessage('Proceso interrumpido. Comprueba las cuentas y vuelve a validar solo las pendientes.')
      } finally {
        setDone(true)
        router.refresh()
      }
    })
  }
  return <div className="intake">
    <div className="section-top">
      <button type="button" className="button primary" aria-haspopup="dialog" disabled={busy}
        onClick={() => { clear(); setMode('single') }}><Plus size={16} aria-hidden="true" />Crear usuario</button>
      <button type="button" className="button secondary" aria-haspopup="dialog" disabled={busy}
        onClick={() => { clear(); setMode('csv') }}>Importar CSV</button>
    </div>
    {mode && <Drawer title={mode === 'single' ? 'Crear usuario' : 'Importar CSV'} wide={mode === 'csv'}
      busy={busy} onDismiss={() => {clear(); setMode(null)}}>
    <p>Las cuentas quedan pendientes de aprobación y sin permisos asignados. No se envían contraseñas ni se modifican cuentas existentes.</p>
    {!configured && <p role="alert">La creación requiere configurar la clave privada en el servidor. Puedes validar la lista.</p>}
    {mode === 'single' ? <form onChange={clear} onSubmit={event => { event.preventDefault(); preview(new FormData(event.currentTarget)) }}>
      <fieldset disabled={busy} className="fields">
        <label>Nombre<input name="name" required minLength={2} maxLength={100} /></label>
        <label>Usuario<input name="username" required minLength={3} maxLength={32} autoComplete="off" /></label>
        <label>Correo<input type="email" name="email" required maxLength={254} /></label>
        <label>Nivel<select name="level_id">{levels.map(level => <option value={level.id} key={level.id}>{level.id} · {level.name}</option>)}</select></label>
        <button className="button secondary">Revisar alta</button>
      </fieldset>
    </form> : <form onChange={clear} onSubmit={event => { event.preventDefault(); preview(new FormData(event.currentTarget)) }}>
      <fieldset disabled={busy} className="fields">
        <label className="wide">CSV UTF-8 · nombre,correo,nivel (1–5) · máximo 100 filas y 64 KB
          <input type="file" name="csv" accept=".csv,text/csv" required />
        </label>
        <button className="button secondary">Validar CSV</button>
      </fieldset>
    </form>}
    {password && <Temporary value={password} dismiss={clear} />}
    {message && <p role="alert" className="notice">{message}</p>}
    {done && !errors && completed === 1 && mode === 'single' && <p role="status" className="notice">Usuario creado. Pendiente de aprobación y sin permisos asignados.</p>}
    {busy && <p role="status">{rows.length ? 'Procesando ' + completed + ' de ' + rows.length : 'Validando…'}</p>}
    {rows.length > 0 && <>
      <p role="status">{done ? rows.slice(0, completed).filter(row => !row.error).length + ' altas pendientes de aprobación' : rows.length + ' registros'} · {errors} con observaciones</p>
      <div className="table-wrap spaced" tabIndex={0} role="region" aria-label="Vista previa">
        <table><thead><tr><th>Fila</th><th>Nombre</th><th>Correo</th><th>Nivel</th><th>Resultado</th></tr></thead>
          <tbody>{rows.map((row, i) => <tr key={row.row}><td>{row.row}</td><td>{row.name} {row.username}</td><td>{row.email}</td>
            <td>{levels.find(l => l.id === row.level_id)?.name || '—'}</td>
            <td>{row.error || (i < completed ? 'Creada' : done ? 'Verificar' : 'Válida')}</td></tr>)}</tbody>
        </table>
      </div>
      {!done && !errors && configured && <form className="stack spaced" onSubmit={event => { event.preventDefault(); submit() }}>
        <label className="check"><input type="checkbox" required disabled={busy} /> Confirmo la creación de las cuentas revisadas{mode === 'single' && ' y que verifiqué el correo del titular'}</label>
        <button className="button primary" disabled={busy}>Crear {rows.length} {rows.length === 1 ? 'instructor' : 'instructores'}</button>
      </form>}
    </>}
    </Drawer>}
  </div>
}

function Temporary({ value, dismiss }: { value: string; dismiss: () => void }) {
  const notice = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const panel = notice.current?.closest('dialog')
    if (!panel) return
    const close = () => { if (!panel.open) dismiss() }
    panel.addEventListener('close', close)
    return () => panel.removeEventListener('close', close)
  }, [dismiss])
  return <div ref={notice} className="notice stack" role="status">
    <PasswordField temporary={value} />
    <small>Entrégala por un canal privado. No podrás volver a consultarla.</small>
    <button type="button" className="button secondary" onClick={dismiss}>Cerrar y ocultar</button>
  </div>
}

export function PasswordControl({ target }: { target?: { id: string; revision: string } }) {
  const router = useRouter()
  const [busy, start] = useTransition()
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const label = target ? 'Reiniciar contraseña' : 'Crear administrador'
  if (password) return <Temporary value={password} dismiss={() => { setPassword(''); router.refresh() }} />
  return <form className="stack spaced" aria-busy={busy} onSubmit={event => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (!window.confirm(label + ' y exigir una contraseña nueva al ingresar. ¿Continuar?')) return
    start(async () => {
      try {
        const result = target ? await restartPassword(target.id, target.revision, true) : await createAdministrator(Object.fromEntries(form), true)
        setPassword('password' in result ? result.password : '')
        setError('error' in result ? result.error : '')
      } catch { setError('Comprueba la cuenta antes de reintentar.') }
    })
  }}>
    {!target && <fieldset className="fields" disabled={busy}>
      <label>Nombre<input name="name" minLength={2} maxLength={100} required /></label>
      <label>Usuario<input name="username" autoComplete="off" minLength={3} maxLength={32} required /></label>
      <small className="wide">Administrador secundario con acceso a la gestión de instructores, licencias y contenido.</small>
    </fieldset>}
    <button className={target ? "button secondary" : "button primary"} disabled={busy}>{busy ? 'Procesando…' : label}</button>
    {error && <p role="alert">{error}</p>}
  </form>
}
