import { ChevronDown } from 'lucide-react'
import { useRef } from 'react'

export function AppMenu({ onSettings }: { onSettings: () => void }) {
  const menu = useRef<HTMLDivElement>(null)
  const settings = useRef<HTMLButtonElement>(null)

  return <div className="app-menu">
    <button type="button" popoverTarget="app-menu-list" aria-haspopup="menu"
      onKeyDown={event => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        if (!menu.current?.matches(':popover-open')) event.currentTarget.click()
        settings.current?.focus()
      }}>Эфир<ChevronDown size={14} aria-hidden="true"/></button>
    <div id="app-menu-list" className="slide-context-menu" popover="auto" role="menu" aria-label="Эфир"
      ref={menu} onToggle={event => {
        if (event.newState === 'open') settings.current?.focus({ preventScroll: true })
      }}>
      <button type="button" role="menuitem" aria-label="Настройки…" aria-haspopup="dialog"
        aria-keyshortcuts="Control+," ref={settings} onClick={() => { menu.current?.hidePopover(); onSettings() }}>
        Настройки…<kbd className="shortcut-key" aria-hidden="true">Ctrl+,</kbd>
      </button>
    </div>
  </div>
}
