'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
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
  const [done, setDone] = useState(false)
  const errors = rows.filter(row => row.error).length
  function clear() {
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
      <button type="button" className="button primary" aria-expanded={mode === 'single'} disabled={busy}
        onClick={() => { clear(); setMode(mode === 'single' ? null : 'single') }}>Crear usuario</button>
      <button type="button" className="button secondary" aria-expanded={mode === 'csv'} disabled={busy}
        onClick={() => { clear(); setMode(mode === 'csv' ? null : 'csv') }}>Importar CSV</button>
    </div>
    {mode && <section key={mode} className="panel form-panel">
    <h2>{mode === 'single' ? 'Crear usuario' : 'Importar CSV'}</h2>
    <p>Las cuentas quedan pendientes de aprobación y sin permisos asignados. No se envían contraseñas ni se modifican cuentas existentes.</p>
    {!configured && <p role="alert">La creación requiere configurar la clave privada en el servidor. Puedes validar la lista.</p>}
    {mode === 'single' ? <form onChange={clear} onSubmit={event => { event.preventDefault(); preview(new FormData(event.currentTarget)) }}>
      <fieldset disabled={busy} className="fields">
        <label>Nombre<input name="name" required minLength={2} maxLength={100} /></label>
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
    {message && <p role="alert" className="notice">{message}</p>}
    {done && !errors && completed === 1 && mode === 'single' && <p role="status" className="notice">Usuario creado. Pendiente de aprobación y sin permisos asignados.</p>}
    {busy && <p role="status">{rows.length ? 'Procesando ' + completed + ' de ' + rows.length : 'Validando…'}</p>}
    {rows.length > 0 && <>
      <p role="status">{done ? completed - errors + ' altas pendientes de aprobación' : rows.length + ' registros'} · {errors} con observaciones</p>
      <div className="table-wrap spaced" tabIndex={0} role="region" aria-label="Vista previa">
        <table><thead><tr><th>Fila</th><th>Nombre</th><th>Correo</th><th>Nivel</th><th>Resultado</th></tr></thead>
          <tbody>{rows.map((row, i) => <tr key={row.row}><td>{row.row}</td><td>{row.name}</td><td>{row.email}</td>
            <td>{levels.find(l => l.id === row.level_id)?.name || '—'}</td>
            <td>{row.error || (i < completed ? 'Creada' : done ? 'Verificar' : 'Válida')}</td></tr>)}</tbody>
        </table>
      </div>
      {!done && !errors && configured && <form className="stack spaced" onSubmit={event => { event.preventDefault(); submit() }}>
        <label className="check"><input type="checkbox" required disabled={busy} /> Confirmo la creación de las cuentas revisadas</label>
        <button className="button primary" disabled={busy}>Crear {rows.length} {rows.length === 1 ? 'instructor' : 'instructores'}</button>
      </form>}
    </>}
    </section>}
  </div>
}
