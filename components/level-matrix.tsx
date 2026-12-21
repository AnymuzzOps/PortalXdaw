import { saveLevels } from '../app/instructors'
import type { Level } from '../lib/levels'
import { SaveButton } from './submit'

const permissions = [['videos', 'Videos'], ['documents', 'Documentos'], ['exclusives', 'Exclusivos']] as const

export function LevelMatrix({ levels }: { levels: Level[] }) {
  return <form action={saveLevels} className="panel form-panel levels">
    <h2>Niveles de instructor</h2>
    <p>Cada nivel es independiente. Los exclusivos requieren también el permiso del formato. Se respetan las licencias y los recursos de administración.</p>
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Matriz de permisos">
      <table><thead><tr><th scope="col">Nivel y descripción</th>
        {permissions.map(([key, label]) => <th scope="col" key={key}>{label}</th>)}
      </tr></thead><tbody>{levels.map(level => <tr key={level.id}>
        <td>
          <input type="hidden" name={level.id + '-revision'} value={level.revision} />
          <label>Nivel {level.id}<input required maxLength={60} name={level.id + '-name'} defaultValue={level.name} /></label>
          <textarea name={level.id + '-description'} rows={2} maxLength={300} defaultValue={level.description}
            aria-label={'Descripción del nivel ' + level.id} placeholder="Descripción" />
        </td>
        {permissions.map(([key, label]) => <td key={key}><input type="checkbox" aria-label={label + ' del nivel ' + level.id}
          name={level.id + '-' + key} defaultChecked={level[key]} /></td>)}
      </tr>)}</tbody></table>
    </div>
    <label className="check"><input type="checkbox" name="confirm" required /> Confirmo los cambios para todos los instructores de estos niveles</label>
    <div className="spaced"><SaveButton>Guardar niveles y permisos</SaveButton></div>
  </form>
}
