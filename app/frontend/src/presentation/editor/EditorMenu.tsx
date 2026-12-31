import { useLayoutEffect, useRef } from 'react'
import type { LucideIcon } from 'lucide-react'

export type Action = { label: string; icon: LucideIcon; run: () => void; key?: string; disabled?: boolean }
export type Anchor = { x: number; y: number; origin: HTMLElement; canvas?: string; block?: number }

export function EditorMenu({ anchor, actions, close }: { anchor: Anchor; actions: Action[]; close: () => void }) {
  const menu = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = menu.current!
    node.style.left = Math.max(4, Math.min(anchor.x, innerWidth - node.offsetWidth - 6)) + 'px'
    node.style.top = Math.max(4, Math.min(anchor.y, innerHeight - node.offsetHeight - 6)) + 'px'
    node.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
    function dismiss(event: PointerEvent) {
      if (!node.contains(event.target as Node)) close()
    }
    window.addEventListener('pointerdown', dismiss)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('resize', close)
    }
  }, [anchor, close])
  function dismiss() {
    anchor.origin.focus({ preventScroll: true })
    close()
  }
  return <div role="menu" className="slide-context-menu" ref={menu} onContextMenu={e => e.preventDefault()}
    onKeyDown={e => {
      e.stopPropagation()
      if (['Escape', 'Tab'].includes(e.key)) { e.preventDefault(); dismiss() }
      if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
        e.preventDefault()
        const items = [...menu.current!.querySelectorAll<HTMLButtonElement>('button:enabled')]
        const i = items.indexOf(document.activeElement as HTMLButtonElement)
        items[(i + (e.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length]?.focus()
      }
    }}>
    {actions.map(({ icon: Icon, label, run, key, disabled }) =>
      <button key={label} type="button" role="menuitem" disabled={disabled} aria-label={label}
        onClick={() => { dismiss(); run() }}><Icon size={15}/>{label}{key && <kbd>{key}</kbd>}</button>)}
  </div>
}
