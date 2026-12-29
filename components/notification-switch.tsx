'use client'

import { useState, useTransition } from 'react'
import { changeNotification } from '../app/notification-settings'

export function NotificationSwitch({kind,enabled,title,description}:{
  kind:string; enabled:boolean; title:string; description:string
}) {
  const [pending,start] = useTransition()
  const [message,setMessage] = useState('')
  function toggle() {
    setMessage('')
    start(async()=>{
      try {
        const saved = await changeNotification(kind,!enabled)
        setMessage(saved?'Guardado':'No se guardó. Revisa el estado actual e inténtalo de nuevo.')
      } catch {
        setMessage('No se pudo confirmar el cambio. Recarga la página.')
      }
    })
  }
  return <article className="panel form-panel notification-setting">
    <div><strong>{title}</strong><p>{description}</p>
      <small role="status">{pending?'Guardando…':message}</small>
    </div>
    <button type="button" role="switch" aria-checked={enabled} aria-label={title} disabled={pending}
      className="button secondary" onClick={toggle}>
      <span aria-hidden="true" />{enabled?'Activo':'Inactivo'}
    </button>
  </article>
}
