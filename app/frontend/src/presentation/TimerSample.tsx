import { uiText } from '../i18n.ts'
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { TimerDigits } from '../display/TimerReadout'
import type { TimerStyle } from '../protocol'

interface Props {
  text: string
  style: TimerStyle
  onChange: (style: TimerStyle) => void
}

type Drag = {
  id: number
  x: number
  y: number
  initial: TimerStyle
  resize?: { edge: string; frame: ReturnType<typeof measure> }
}
const arrows: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
}

function measure(frame: HTMLDivElement) {
  const box = frame.getBoundingClientRect()
  const digits = frame.querySelector('strong')!.getBoundingClientRect()
  return {
    digits, left: box.left + frame.clientLeft, top: box.top + frame.clientTop,
    width: Math.max(1, frame.clientWidth - digits.width),
    height: Math.max(1, frame.clientHeight - digits.height),
  }
}

function percent(distance: number, space: number, snap: boolean) {
  const value = Math.round(distance * 1000 / space) / 10
  if (snap) {
    for (const guide of [0, 50, 100]) {
      if (Math.abs(distance - guide * space / 100) < 4) return guide
    }
  }
  return Math.min(100, Math.max(0, value))
}

// Проекция движения мыши на диагональ сохраняет пропорции шрифта.
// Измерения берём при захвате, чтобы округление не накапливалось на каждом шаге.
function resizeTimer(grab: Drag, clientX: number, clientY: number): TimerStyle {
  const { edge, frame } = grab.resize!
  const { digits, left, top } = frame
  const width = frame.width + digits.width
  const height = frame.height + digits.height
  const west = edge.endsWith('w')
  const north = edge.startsWith('n')
  const anchorX = (west ? digits.right : digits.left) - left
  const anchorY = (north ? digits.bottom : digits.top) - top
  const dx = (clientX - grab.x) * (west ? -1 : 1)
  const dy = (clientY - grab.y) * (north ? -1 : 1)
  const ratio = 1 + (dx * digits.width + dy * digits.height) / (digits.width ** 2 + digits.height ** 2)
  const initial = grab.initial.size
  const room = Math.min((west ? anchorX : width - anchorX) / digits.width,
    (north ? anchorY : height - anchorY) / digits.height)
  const limit = Math.max(initial, Math.floor(room * initial * 10) / 10)
  const size = Math.min(10, limit, Math.max(3, Math.round(initial * ratio * 10) / 10))
  if (size === initial) return grab.initial
  const w = digits.width * size / initial
  const h = digits.height * size / initial
  const x = percent(anchorX - (west ? w : 0), width - w, false)
  const y = percent(anchorY - (north ? h : 0), height - h, false)
  return { ...grab.initial, size, offset: { x, y } }
}

export function TimerSample({ text, style, onChange }: Props) {
  const drag = useRef<Drag | null>(null)
  const [moving, setMoving] = useState(false)
  const [resize, setResize] = useState<{ edge: string; text: string }>()

  function move(event: PointerEvent<HTMLDivElement>) {
    const grab = drag.current
    if (grab?.id !== event.pointerId) return
    if (grab.resize) {
      onChange(resizeTimer(grab, event.clientX, event.clientY))
      return
    }
    const { digits, left, top, width, height } = measure(event.currentTarget)
    const x = percent(event.clientX - left - grab.x * digits.width, width, !event.altKey)
    const y = percent(event.clientY - top - grab.y * digits.height, height, !event.altKey)
    onChange({ ...style, offset: { x, y } })
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || drag.current) return
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture(event.pointerId)
    const frame = measure(event.currentTarget)
    const edge = (event.target as HTMLElement).dataset.edge
    if (edge) {
      drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, initial: style, resize: { edge, frame } }
      setResize({ edge, text })
      return
    }
    const { digits } = frame
    const dx = event.clientX - digits.left
    const dy = event.clientY - digits.top
    const hit = dx >= -5 && dx <= digits.width + 5 && dy >= -5 && dy <= digits.height + 5
    drag.current = { id: event.pointerId, initial: style,
      x: hit ? dx / digits.width : .5, y: hit ? dy / digits.height : .5 }
    setMoving(true)
    if (!hit) move(event)
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    if (drag.current?.id !== event.pointerId) return
    if (event.type === 'pointercancel') onChange(drag.current.initial)
    drag.current = null
    setMoving(false)
    setResize(undefined)
  }

  function nudge(event: KeyboardEvent<HTMLDivElement>) {
    const delta = arrows[event.key]
    if (!delta || drag.current) return
    event.preventDefault()
    event.stopPropagation()
    const { digits, left, top, width, height } = measure(event.currentTarget)
    const point = style.offset ?? {
      x: percent(digits.left - left, width, false), y: percent(digits.top - top, height, false),
    }
    const step = event.shiftKey ? 5 : 0.5
    const x = percent(point.x + delta[0] * step, 100, false)
    const y = percent(point.y + delta[1] * step, 100, false)
    onChange({ ...style, offset: { x, y } })
  }

  const point = style.offset
  return <div className="timer-sample" role="group" aria-label={uiText("Пример в кадре")} tabIndex={0}
    aria-description={uiText("Стрелки перемещают цифры, с Shift шаг крупнее. Esc отменяет правку.")}
    style={{ cursor: resize ? resize.edge + '-resize' : undefined }}
    title={uiText("За угол — размер. Стрелки — точное положение. Alt отключает привязку.")}
    data-moving={moving} onKeyDown={nudge} onPointerDown={start} onPointerMove={move}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
    {moving && <>
      <span className="timer-guide-x" data-active={point?.x === 50}/>
      <span className="timer-guide-y" data-active={point?.y === 50}/>
    </>}
    <TimerDigits text={resize?.text ?? text} style={style}>
      {['nw', 'ne', 'sw', 'se'].map(edge =>
        <span key={edge} data-edge={edge} aria-hidden="true" style={{ cursor: edge + '-resize' }}/>)}
    </TimerDigits>
  </div>
}
