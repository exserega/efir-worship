import { useId, useRef, type ReactNode } from 'react'

export function ToolMenu({ label, icon, children, className = 'icon-button' }: { label: string; icon: ReactNode; children: ReactNode; className?: string }) {
  const id = useId()
  const target = useRef<HTMLButtonElement>(null)
  return <>
    <button type="button" className={className} ref={target} aria-label={label} title={label} popoverTarget={id}>{icon}</button>
    <div id={id} popover="auto" className="format-menu" onToggle={event => {
      const popup = event.currentTarget
      if (event.newState !== 'open') return
      const r = target.current!.getBoundingClientRect()
      popup.style.left = Math.max(6, Math.min(innerWidth - popup.offsetWidth - 6, r.left + r.width / 2 - popup.offsetWidth / 2)) + 'px'
      popup.style.top = (r.bottom + popup.offsetHeight + 8 < innerHeight ? r.bottom + 6 : Math.max(4, r.top - popup.offsetHeight - 6)) + 'px'
    }}><strong>{label}</strong>{children}</div>
  </>
}
