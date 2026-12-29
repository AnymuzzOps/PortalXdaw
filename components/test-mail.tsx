'use client'

import { useActionState, useState } from 'react'
import { Mail } from 'lucide-react'
import { sendTestMail } from '../app/test-mail'
import { Drawer } from './drawer'

export function TestMail({ready}:{ready:boolean}) {
  const [request,setRequest] = useState('')
  return <>
    <button className="button primary" type="button" aria-haspopup="dialog" onClick={()=>setRequest(crypto.randomUUID())}>
      <Mail size={16} aria-hidden="true" /> Enviar correo de prueba
    </button>
    {request && <TestForm ready={ready} request={request} close={()=>setRequest('')} />}
  </>
}

function TestForm({ready,request,close}:{ready:boolean; request:string; close:()=>void}) {
  const [email,setEmail] = useState('')
  const [result,action,pending] = useActionState(sendTestMail,{ok:false,message:''})
  return <Drawer title="Enviar correo de prueba" busy={pending} onDismiss={close}>
    <form className="stack" action={action}>
      <p>Se enviará un correo real desde notificaciones@xdaw.cl. La prueba no cambia los envíos automáticos.</p>
      <input type="hidden" name="request" value={request} />
      <label>Correo destinatario
        <input name="email" type="email" required maxLength={254} autoComplete="off" value={email}
          onChange={event=>setEmail(event.target.value)} readOnly={pending || result.finished} />
      </label>
      {!ready && <p role="status" className="notice">Pendiente de configuración. Revisa SMTP, la URL del portal y el historial de Supabase.</p>}
      {result.message && !pending && <p className="notice" role={result.ok?'status':'alert'} style={{overflowWrap:'anywhere'}}>{result.message}</p>}
      {result.finished ? <button type="button" className="button secondary" onClick={close}>Cerrar</button> :
        <button type="submit" className="button primary" disabled={!ready || pending} aria-busy={pending}>
          {pending?'Enviando…':'Enviar prueba'}
        </button>}
    </form>
  </Drawer>
}
