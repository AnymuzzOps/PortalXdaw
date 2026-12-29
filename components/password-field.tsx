'use client'

import { useId, useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'

export function PasswordField({ current = false, temporary }: { current?: boolean; temporary?: string }) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const generated = temporary !== undefined
  const label = generated ? 'Contraseña temporal' : 'Contraseña'
  const Icon = visible ? EyeOff : Eye
  return <div className="password-field">
    <label htmlFor={id}>{label}</label>
    <div>
      <input id={id} name={generated ? undefined : "password"} value={temporary} readOnly={generated} type={visible ? 'text' : 'password'}
        autoComplete={generated ? 'off' : current ? 'current-password' : 'new-password'} autoFocus={current}
        autoCapitalize="none" spellCheck={false} required={!generated} minLength={generated || current ? undefined : 8} maxLength={current ? 1024 : 128} />
      <button type="button" aria-controls={id} aria-label={(visible ? 'Ocultar ' : 'Mostrar ') + label.toLowerCase()}
        onClick={() => setVisible(value => !value)}><Icon size={20} aria-hidden="true" /></button>
    </div>
  </div>
}
