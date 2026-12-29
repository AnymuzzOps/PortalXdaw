import { Login } from './login'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { login, recover, reset, signup } from '../app/actions'
import { Brand } from './shell'
import { Submit } from './submit'

const modes = {
  acceso: ['Iniciar sesión', 'Ingresa con tu cuenta XDAW.', 'Ingresar', login],
  registro: ['Registro de instructor', 'Tu solicitud requiere aprobación administrativa.', 'Solicitar acceso', signup],
  recuperar: ['Recuperar contraseña', 'Te enviaremos un enlace al correo asociado a tu cuenta.', 'Enviar enlace', recover],
  restablecer: ['Restablecer contraseña', 'Elige una contraseña de al menos ocho caracteres.', 'Cambiar contraseña', reset],
} as const
export type AccessMode = keyof typeof modes

export function Access({ mode, ready, message }: { mode: AccessMode | 'denegado'; ready: boolean; message: string }) {
  const settings = mode === 'denegado' ? null : modes[mode]
  return <div className="access-layout"><div className={mode === 'acceso' ? 'access-art login-art' : 'access-art'}><Brand /><div><p className="eyebrow">EXOTIC DANCE WORKOUT</p><h2>Tu espacio <em>XDAW.</em></h2></div></div>
    <main id="contenido" className="access-main"><div className="access-card">
      <span className="eyebrow">Portal de instructores</span>
      <h1>{settings?.[0] || 'Acceso denegado'}</h1><p>{settings?.[1] || 'Esta cuenta está pendiente, suspendida o no tiene los permisos necesarios.'}</p>
      {message && <p className="notice" role="status">{message}</p>}
      {!ready && settings && <p className="notice" role="status">El servicio de autenticación aún no está disponible para esta pantalla.</p>}
      {mode === 'acceso' ? <Login ready={ready} /> : settings && <form action={settings[3]} className="stack"><fieldset disabled={!ready} className="stack">
        {mode === 'registro' && <label>Nombre completo<input name="name" autoComplete="name" required maxLength={100} /></label>}
        {(mode === 'registro' || mode === 'recuperar') && <label>Correo electrónico<input name="email" type="email" autoComplete="email" required maxLength={254} /></label>}
        {mode !== 'recuperar' && <label>Contraseña<input name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></label>}
        <Submit label={settings[2]} />
      </fieldset></form>}
      <div className="access-links">
        {mode === 'acceso' ? <><Link href="/recuperar">Olvidé mi contraseña</Link><Link href="/registro">Solicitar acceso <ArrowRight size={16} /></Link></> : <Link href="/acceso">Volver a inicio de sesión</Link>}
      </div>
      <Link href="/demo" className="inline-link">Explorar demostración <ArrowUpRight size={16} /></Link>
    </div></main></div>
}
