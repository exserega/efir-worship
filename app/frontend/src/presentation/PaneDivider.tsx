import { uiText } from '../i18n.ts'
import { useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'

interface Props {
  pane: string
  label: string
  controls: string
  value: number
  min: number
  max: number
  defaultValue: number
  horizontal?: boolean
  reverse?: boolean
  onResize: (size: number, done: boolean) => void
}

export function PaneDivider({ pane, label, controls, value, min, max, defaultValue, horizontal = false, reverse = false, onResize }: Props) {
  const drag = useRef<{ pointer: number; position: number; size: number } | null>(null)
  const [dragging, setDragging] = useState(false)
  const direction = reverse ? -1 : 1
  const coordinate = (event: PointerEvent<HTMLDivElement>) => horizontal ? event.clientY : event.clientX

  function resize(size: number, done: boolean) {
    onResize(Math.min(max, Math.max(min, size)), done)
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return
    event.preventDefault()
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { pointer: event.pointerId, position: coordinate(event), size: value }
    setDragging(true)
  }

  function move(event: PointerEvent<HTMLDivElement>, done = false) {
    const start = drag.current
    if (start?.pointer !== event.pointerId) return
    resize(start.size + direction * (coordinate(event) - start.position), done)
    if (done) clearDrag()
  }

  function clearDrag() {
    drag.current = null
    setDragging(false)
  }

  function cancel(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointer !== event.pointerId) return
    resize(value, true)
    clearDrag()
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    const previous = horizontal ? 'ArrowUp' : 'ArrowLeft'
    const next = horizontal ? 'ArrowDown' : 'ArrowRight'
    const step = event.shiftKey ? 48 : 12
    const size = event.key === previous ? value - direction * step
      : event.key === next ? value + direction * step
      : event.key === 'Home' ? min
      : event.key === 'End' ? max
      : event.key === 'Enter' ? defaultValue : undefined
    if (size === undefined) return
    event.preventDefault()
    resize(size, true)
  }

  return <div className={'pane-divider divider-' + pane} data-dragging={dragging} tabIndex={0}
    role="separator" aria-orientation={horizontal ? 'horizontal' : 'vertical'} aria-controls={controls}
    aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value} aria-valuetext={`${value}${uiText(" пикселей")}`}
    title={label + uiText(" · Потяните границу. Двойной щелчок — сброс")}
    onPointerDown={start} onPointerMove={move} onPointerUp={(event) => move(event, true)}
    onPointerCancel={cancel} onLostPointerCapture={cancel} onKeyDown={keyDown}
    onDoubleClick={() => resize(defaultValue, true)} />
}
