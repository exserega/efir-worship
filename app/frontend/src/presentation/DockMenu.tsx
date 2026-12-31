import { useId, useRef, useState, type ReactNode } from 'react'
import './dock-menu.css'

interface Props {
  label: string
  title: string
  trigger: ReactNode
  active?: boolean
  menuRef?: React.RefObject<HTMLDivElement | null>
  children: ReactNode
}

export function DockMenu({ label, title, trigger, active, menuRef, children }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)

  return <>
    <button type="button" ref={button} popoverTarget={id} className="dock-menu-trigger"
      aria-label={label} aria-expanded={open} title={title} data-active={active}>{trigger}</button>
    <div ref={menuRef} className="dock-menu slide-context-menu" id={id} popover="auto" role="group" aria-label={label}
      onToggle={event => {
        const shown = event.newState === 'open'
        setOpen(shown)
        if (!shown) return
        const box = event.currentTarget
        const rect = button.current!.getBoundingClientRect()
        const side = button.current!.closest('.output-tools[data-view=side] .dock-tabs')
        const left = Math.min(side ? rect.right + 6 : rect.right - box.offsetWidth, innerWidth - 6 - box.offsetWidth)
        const above = rect.top - box.offsetHeight - 4
        const below = rect.bottom + 4
        const top = side ? Math.min(rect.top, innerHeight - box.offsetHeight - 6)
          : below + box.offsetHeight <= innerHeight - 6 ? below : above
        box.style.left = Math.max(6, left) + 'px'
        box.style.top = Math.max(6, top) + 'px'
        const selected = box.querySelector<HTMLButtonElement>('button[aria-pressed=true]:enabled')
        const first = selected ?? box.querySelector<HTMLButtonElement>('button:enabled')
        first?.focus({ preventScroll: true })
      }}
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== button.current) {
          event.currentTarget.hidePopover()
        }
      }}
      onClickCapture={event => {
        if (!(event.target as Element).closest('button:enabled')) return
        event.currentTarget.hidePopover()
        button.current?.focus({ preventScroll: true })
      }}
      onKeyDown={event => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          event.currentTarget.hidePopover()
          button.current?.focus()
        }
        if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
        event.preventDefault()
        const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'))
        const current = rows.indexOf(document.activeElement as HTMLButtonElement)
        const next = current + (event.key === 'ArrowUp' ? -1 : 1)
        const index = event.key === 'Home' ? 0 : event.key === 'End' ? rows.length - 1 : (next + rows.length) % rows.length
        rows[index]?.focus()
      }}>
      {children}
    </div>
  </>
}
