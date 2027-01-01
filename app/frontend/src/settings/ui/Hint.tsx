import { uiText } from '../../i18n.ts'
import { CircleHelp } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

const gap = 6
const margin = 8

// Подсказка не выходит за область настроек: при нехватке места справа
// открывается влево, снизу — над значком.
function place(anchor: HTMLElement, tip: HTMLElement): CSSProperties {
  const bounds = (anchor.closest('.pref-content, dialog') ?? document.body).getBoundingClientRect()
  const icon = anchor.getBoundingClientRect()
  const width = Math.min(230, bounds.width - 2 * margin)
  tip.style.width = width + 'px'
  const height = tip.getBoundingClientRect().height
  let left = icon.left
  if (left + width > bounds.right - margin) left = Math.max(bounds.left + margin, icon.right - width)
  let top = icon.bottom + gap
  if (top + height > bounds.bottom - margin && icon.top - gap - height >= bounds.top + margin) top = icon.top - gap - height
  return { left, top, width }
}

export function Hint({ text, label = uiText("Пояснение") }: { text: string; label?: string }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)
  const [position, setPosition] = useState<CSSProperties>()

  useLayoutEffect(() => {
    if (!open || !button.current || !tip.current) return setPosition(undefined)
    setPosition(place(button.current, tip.current))
  }, [open, text])

  useEffect(() => {
    const dialog = button.current?.closest('dialog')
    if (!open || !dialog) return
    function dismiss(event: Event) {
      event.preventDefault()
      setOpen(false)
    }
    function scrolled(event: Event) {
      if (!(event.target instanceof Node) || !tip.current?.contains(event.target)) setOpen(false)
    }
    dialog.addEventListener('cancel', dismiss, true)
    dialog.addEventListener('scroll', scrolled, true)
    return () => {
      dialog.removeEventListener('cancel', dismiss, true)
      dialog.removeEventListener('scroll', scrolled, true)
    }
  }, [open])

  return <span className="pref-hint"
    onPointerEnter={event => { if (event.pointerType === 'mouse') setOpen(true) }}
    onPointerLeave={() => { if (!button.current?.matches(':focus-visible')) setOpen(false) }}>
    <button ref={button} type="button" aria-label={label} aria-describedby={id} aria-expanded={open}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setOpen(true) }}
      onBlur={() => setOpen(false)} onClick={() => setOpen(value => !value)}
      onKeyDown={event => {
        if (event.key !== 'Escape' || !open) return
        event.preventDefault()
        event.stopPropagation()
        setOpen(false)
      }}>
      <CircleHelp size={14} aria-hidden="true"/>
    </button>
    <span ref={tip} role="tooltip" id={id} hidden={!open}
      style={position ?? { left: -9999, top: 0, visibility: open ? 'hidden' : undefined }}>{text}</span>
  </span>
}
