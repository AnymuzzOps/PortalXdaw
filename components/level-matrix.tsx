import { saveLevels } from '../app/instructors'
import type { Level } from '../lib/levels'
import { SaveButton } from './submit'

export function LevelMatrix({ levels }: { levels: Level[] }) {
  return <form action={saveLevels} className="panel form-panel levels">
    <h2>Niveles de instructor</h2>
    <p>El nivel no otorga acceso. Para cambiar permisos, selecciona Revisar en la cuenta del instructor.</p>
    <div className="table-wrap" tabIndex={0} role="region" aria-label="Niveles de instructor">
      <table><thead><tr><th scope="col">Nivel y descripción</th>
      </tr></thead><tbody>{levels.map(level => <tr key={level.id}>
        <td>
          <input type="hidden" name={level.id + '-revision'} value={level.revision} />
          <label>Nivel {level.id}<input required maxLength={60} name={level.id + '-name'} defaultValue={level.name} /></label>
          <textarea name={level.id + '-description'} rows={2} maxLength={300} defaultValue={level.description}
            aria-label={'Descripción del nivel ' + level.id} placeholder="Descripción" />
        </td>
      </tr>)}</tbody></table>
    </div>
    <label className="check"><input type="checkbox" name="confirm" required /> Confirmo los cambios para todos los instructores de estos niveles</label>
    <div className="spaced"><SaveButton>Guardar niveles</SaveButton></div>
  </form>
}
