import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleHelp, X } from 'lucide-react'
import type { Color, Role } from 'chessops/types'

export function Piece({ role, color }: { role: Role; color: Color }) {
  return <i aria-hidden="true" className={'piece ' + role + ' ' + color} />
}
export function IconButton({
  label,
  onClick,
  children,
  disabled,
  className = '',
}: {
  label: string
  onClick: () => void
  children: ReactNode
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      className={'icon-btn ' + className}
      onClick={onClick}
      title={label}
      aria-label={label}
      disabled={disabled}
    >
      {children}
    </button>
  )
}
export function Dialog({
  title,
  close,
  children,
  compact = false,
}: {
  title: string
  close: () => void
  children: ReactNode
  compact?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const popup = ref.current!
    popup.showModal()
    const primary = popup.querySelector<HTMLInputElement>('[data-focus]')
    primary?.focus()
    primary?.select()
    return () => popup.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={compact ? 'compact' : ''}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section className="dialog-body">
        <header className="dialog-title">
          <h2>{title}</h2>
          <IconButton label="Close" onClick={close}>
            <X />
          </IconButton>
        </header>
        {children}
      </section>
    </dialog>
  )
}

function Hint({ text, label }: { text: string; label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="hint-wrap">
      <button
        type="button"
        className="hint"
        aria-label={label + ' help'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        onBlur={() => setOpen(false)}
      >
        <CircleHelp size={15} />
      </button>
      <span className={'tip' + (open ? ' show' : '')} role="tooltip">
        {text}
      </span>
    </span>
  )
}
export function Switch({
  label,
  on,
  change,
  tip,
  disabled,
}: {
  label: string
  on: boolean
  change: (v: boolean) => void
  tip?: string
  disabled?: boolean
}) {
  return (
    <div className="switch-line">
      <button
        type="button"
        disabled={disabled}
        className="switch"
        role="switch"
        aria-label={label}
        aria-checked={on}
        onClick={() => change(!on)}
      >
        <span>{label}</span>
        <i className="track" />
      </button>
      {tip && <Hint text={tip} label={label} />}
    </div>
  )
}

export function useTime(offset: number, running: boolean) {
  const [time, set] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    set(Date.now())
    const timer = window.setInterval(() => set(Date.now()), 100)
    return () => clearInterval(timer)
  }, [running])
  return (running ? time : Date.now()) + offset
}
