'use client'

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Plus, X } from 'lucide-react'
import styles from './drawer.module.css'

type Props = {
  title: string
  children: ReactNode
  onDismiss: () => void
  action?: boolean
  busy?: boolean
  wide?: boolean
}

// Mount only while open. The portal keeps table and grid styles out of the form.
export function Drawer({ title, children, onDismiss, action, busy, wide }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const heading = useId()
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useLayoutEffect(() => {
    const el = dialog.current!
    el.scrollTop = 0
    el.querySelector('h2')?.focus()
  }, [title])

  function dismiss() {
    const el = dialog.current
    if (!busy && !el?.querySelector('[aria-busy="true"]')) el?.close()
  }

  return createPortal(<dialog ref={dialog} className={styles.drawer} data-wide={wide} data-action={action || undefined}
    aria-labelledby={heading} onClose={event => { if (!event.currentTarget.open) onDismiss() }}
    onCancel={event => { event.preventDefault(); dismiss() }}
    onClick={event => { if (event.target === dialog.current) dismiss() }}>
    <div className={styles.inner} key={title}>
      <div className="section-top">
        <h2 id={heading} tabIndex={-1}>{title}</h2>
        <button type="button" disabled={busy} aria-label="Cerrar panel" onClick={dismiss}><X size={20} /></button>
      </div>
      {children}
    </div>
  </dialog>, document.body)
}

type ActionProps = Pick<Props,'children'|'wide'> & {
  label: string
  context?: string
  create?: boolean
  danger?: boolean
}

export function DrawerAction({ label, context, children, create, danger, wide }: ActionProps) {
  const [open,setOpen] = useState(false)
  return <>
    <button type="button" aria-haspopup="dialog" className={create ? 'button primary' : 'button secondary'}
      data-danger={danger} onClick={() => setOpen(true)}>
      {create && <Plus size={16} aria-hidden="true" />}{label}
    </button>
    {open && <Drawer action title={label} wide={wide} onDismiss={() => setOpen(false)}>
      {context && <p>{context}</p>}
      {children}
    </Drawer>}
  </>
}
