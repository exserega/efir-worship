import { uiText } from '../i18n.ts'
import { Check, X } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { durationText } from '../display/TimerReadout'
import type { Command } from '../protocol'
import './timer-seek.css'

interface Control {
  timerId: string
  snapshot: string
  enabled: boolean
  command: (command: Command) => Promise<boolean>
}

function readSeconds(value: string) {
  if (!/^(?:\d{1,5}|\d{1,4}:[0-5]\d|\d{1,2}:[0-5]\d:[0-5]\d)$/.test(value.trim())) return null
  const seconds = value.trim().split(':').reduce((total, part) => total * 60 + Number(part), 0)
  return seconds <= 86400 ? seconds : null
}

export function TimerDigitsButton({ text, enabled, timerId, command, snapshot }: Control & { text: string }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [restoreFocus, setRestoreFocus] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const initial = useRef(text)
  const seconds = readSeconds(draft ?? '')
  useEffect(() => setDraft(null), [snapshot])
  useEffect(() => {
    if (!restoreFocus || !enabled || draft != null) return
    trigger.current?.focus()
    setRestoreFocus(false)
  }, [restoreFocus, enabled, draft])
  function close() {
    setDraft(null)
    setRestoreFocus(true)
  }
  if (draft == null) {
    return <button ref={trigger} className="timer-digits" type="button" disabled={!enabled}
      aria-label={uiText("Изменить остаток ") + text} title={uiText("Задать оставшееся время")}
      onClick={() => { initial.current = text; setDraft(text) }}>
      <output aria-live="off">{text}</output>
    </button>
  }
  return <form className="timer-entry" onSubmit={async event => {
    event.preventDefault()
    if (seconds == null || !enabled) return
    if (draft === initial.current || draft === text ||
        await command({ action: 'set_timer_remaining', timer_id: timerId, remaining_seconds: seconds })) {
      close()
    } else {
      field.current?.focus()
    }
  }} onKeyDown={event => {
    event.stopPropagation()
    if (event.key === 'Escape') { event.preventDefault(); close() }
  }}>
    <input ref={field} autoFocus aria-label={uiText("Оставшееся время")} type="text" autoComplete="off"
      title={uiText("Секунды, М:СС или Ч:ММ:СС")} value={draft} maxLength={8} readOnly={!enabled}
      aria-invalid={seconds == null} onFocus={event => event.target.select()}
      onChange={event => setDraft(event.target.value)}/>
    <button type="submit" aria-label={uiText("Установить время")} title={uiText("Установить время (Enter)")}
      disabled={!enabled || seconds == null}><Check size={17}/></button>
    <button type="button" aria-label={uiText("Отменить ввод времени")} title={uiText("Отменить (Esc)")} onClick={close}><X size={16}/></button>
    {seconds == null && <small>{uiText("Секунды, М:СС или Ч:ММ:СС, до 24 часов")}</small>}
  </form>
}

interface Drag {
  id: number
  max: number
}

export function TimerSeek({ duration, seconds, enabled, timerId, command, snapshot }: Control & {
  duration: number; seconds: number
}) {
  const drag = useRef<Drag | null>(null)
  const [hover, preview] = useState<number | null>(null)
  const [dragging, setDragging] = useState(false)
  const max = drag.current?.max ?? Math.max(duration, seconds)
  const value = dragging && hover != null ? hover : seconds

  function cancel() {
    drag.current = null
    setDragging(false)
    preview(null)
  }
  useEffect(() => {
    cancel()
    window.addEventListener('blur', cancel)
    return () => window.removeEventListener('blur', cancel)
  }, [enabled, snapshot])

  function position(event: PointerEvent<HTMLInputElement>) {
    const { left, width } = event.currentTarget.getBoundingClientRect()
    const ratio = (event.clientX - left - 6) / Math.max(1, width - 12)
    return Math.max(0, Math.min(86400, max, Math.round(ratio * max)))
  }

  function apply(next: number) {
    if (enabled && next !== seconds) {
      void command({ action: 'set_timer_remaining', timer_id: timerId, remaining_seconds: next })
    }
  }

  // Пока указатель захвачен, меняются только подсказка и положение бегунка на пульте.
  const percent = 100 * value / max + '%'
  return <div className="timer-progress" data-dragging={dragging}>
    <input type="range" aria-label={uiText("Остаток таймера")} aria-valuetext={durationText(value)}
      min={0} max={max} step={1} value={value} aria-disabled={!enabled}
      style={{ backgroundSize: percent + ' 4px, 100% 4px' }}
      onPointerDown={event => {
        event.preventDefault()
        if (!enabled || !event.isPrimary || event.button !== 0) return
        event.currentTarget.focus()
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { id: event.pointerId, max }
        setDragging(true)
        preview(position(event))
      }}
      onPointerMove={event => {
        if (enabled && event.isPrimary && (!event.buttons || event.pointerId === drag.current?.id)) preview(position(event))
      }}
      onPointerUp={event => {
        if (drag.current?.id !== event.pointerId) return
        cancel()
        apply(position(event))
      }}
      onPointerLeave={() => { if (!drag.current) preview(null) }}
      onBlur={cancel} onLostPointerCapture={cancel} onPointerCancel={cancel}
      onKeyDown={event => {
        if (!drag.current && enabled) return
        if (event.key === 'Tab') return
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Escape') cancel()
      }}
      onChange={event => { if (!drag.current) apply(event.currentTarget.valueAsNumber) }}/>
    {hover != null && <span aria-hidden data-before={hover > max / 2} style={{ left: 100 * hover / max + '%' }}>
      {durationText(hover)}
    </span>}
  </div>
}
