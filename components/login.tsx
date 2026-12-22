'use client'

import { useState } from 'react'
import { login } from '../app/actions'
import { Submit } from './submit'

export function Login({ ready }: { ready: boolean }) {
  const [username, setUsername] = useState('')
  const [step, setStep] = useState<'user' | 'password'>('user')
  if (step === 'user') return <form key="user" className="stack" onSubmit={event => {
    event.preventDefault()
    if (username.trim()) {
      setUsername(username.trim())
      setStep('password')
    }
  }}>
    <fieldset disabled={!ready} className="stack">
      <label>Usuario<input name="username" autoComplete="username" autoCapitalize="none"
        value={username} onChange={event => setUsername(event.target.value)} required maxLength={254} pattern=".*\S.*" /></label>
      <Submit label="Continuar" />
    </fieldset>
  </form>
  return <form key="password" action={login} className="stack">
    <fieldset disabled={!ready} className="stack">
      <div className="section-top"><strong style={{ overflowWrap: 'anywhere' }}>{username}</strong>
        <button className="button secondary" type="button" onClick={() => setStep('user')}>Cambiar usuario</button>
      </div>
      <input type="hidden" name="username" value={username} />
      <label>Contraseña<input name="password" type="password" autoComplete="current-password" required autoFocus maxLength={1024} /></label>
      <small>Si recibiste una clave temporal, ingrésala para crear tu contraseña personal.</small>
      <Submit label="Ingresar" />
    </fieldset>
  </form>
}
