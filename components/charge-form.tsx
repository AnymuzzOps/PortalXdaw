'use client'

import { useState } from 'react'
import { issueCharge } from '../app/payment-actions'
import { SaveButton } from './submit'

type Option = {id:string; name:string}
type DocumentOption = Option & {instructor_id:string}

export function ChargeForm({members,licenses,certificates,kinds}:{
  members:Option[]; licenses:DocumentOption[]; certificates:DocumentOption[]; kinds:Record<string,string>
}) {
  const [person,setPerson] = useState('')
  const [kind,setKind] = useState('instructor')
  const documents = kind==='certificate' ? certificates : licenses
  return <form action={issueCharge} className="stack">
    <label>Instructor<select required name="instructor" value={person} onChange={e=>setPerson(e.target.value)}>
      <option value="">Selecciona un instructor activo</option>
      {members.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
    </select></label>
    <label>Tipo<select name="kind" value={kind} onChange={e=>setKind(e.target.value)}>
      {Object.entries(kinds).map(([key,name])=><option key={key} value={key}>{name}</option>)}
    </select></label>
    {kind!=='instructor' && <label>{kind==='certificate'?'Certificado':'Licencia'} vinculada al cobro (opcional)
      <select name="link" key={person+kind}><option value="">Sin documento previo</option>
        {documents.filter(d=>d.instructor_id===person).map(d=><option value={d.id} key={d.id}>{d.name}</option>)}
      </select></label>}
    <label>Concepto<input name="concept" required minLength={2} maxLength={80} /></label>
    <label>Referencia única por instructor<input name="reference" required pattern="[A-Za-z0-9_\-]{3,48}" />
      <small>Usa letras sin acentos, números o guiones. Reutiliza la referencia si reintentas el mismo cobro.</small></label>
    <label>Monto en CLP<input type="number" name="amount" min={1} max={99999999} required /></label>
    <SaveButton>Crear cobro de prueba</SaveButton>
  </form>
}
