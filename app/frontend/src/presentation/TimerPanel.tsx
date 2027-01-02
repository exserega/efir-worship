import { closingQuote, uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { ChevronRight, Check, Clock3, Minus, Pause, Pencil, Play, Plus, RotateCcw, Snowflake } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { timerStatus, timerText } from '../display/TimerReadout'
import { surfaceNames, surfaces } from '../protocol'
import type { Command, ShowTimer, State, Surface } from '../protocol'
import { TimerForm } from './TimerForm'
import { TimerDigitsButton, TimerSeek } from './TimerSeek'
import './timer-panel.css'
import './timer-cards.css'

type Props = { state: State; enabled: boolean; command: (c: Command) => Promise<boolean> }
type Control = Pick<Props, 'enabled' | 'command'>

function Adjustment({ id, command, enabled, running, seconds }: Control & {
  id: string; running: boolean; seconds?: number
}) {
  const key = 'efir.timer.step.' + id
  const [value, setValue] = useState(() => {
    try { return localStorage.getItem(key) || '15' } catch { return '15' }
  })
  const lastValue = useRef(value)
  const amount = Number(value)
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= 999
  const adjust = (direction: number) => running
    ? command({ action: 'adjust_timer', timer_id: id, delta_seconds: amount * direction })
    : command({ action: 'set_timer_remaining', timer_id: id,
      remaining_seconds: Math.max(0, Math.min(86400, (seconds ?? 0) + amount * direction)) })
  const disabled = !enabled || !valid || (!running && seconds == null)
  const hint = !valid ? uiText("Введите от 1 до 999 секунд") : !running && seconds == null ? uiText("Доступно во время отсчёта") : ''
  return <div className="timer-adjust" role="group" aria-label={uiText("Поправка времени")}>
    <button type="button" disabled={disabled || seconds === 0} aria-label={uiText("Убавить время")} title={hint || uiText("Убавить ") + amount + uiText(" с")}
      onClick={() => void adjust(-1)}><Minus size={15}/></button>
    <label title={uiText("Шаг от 1 до 999 секунд")}>
      <input type="text" inputMode="numeric" aria-label={uiText("Шаг в секундах")} aria-invalid={!valid}
        value={value} maxLength={3} onFocus={e => e.target.select()}
        onChange={e => {
          const text = e.target.value
          if (!/^\d{0,3}$/.test(text)) return
          setValue(text)
          if (Number(text)) {
            lastValue.current = String(Number(text))
            try { localStorage.setItem(key, lastValue.current) } catch { /* Шаг остаётся доступен до закрытия вкладки. */ }
          }
        }}
        onBlur={() => setValue(valid ? String(amount) : lastValue.current)}
        onKeyDown={e => {
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() }
        }}/>
      {uiText("с")}
    </label>
    <button type="button" disabled={disabled || (!running && seconds != null && seconds >= 86400)}
      aria-label={uiText("Добавить время")} title={hint || uiText("Добавить ") + amount + uiText(" с")}
      onClick={() => void adjust(1)}><Plus size={15}/></button>
  </div>
}

function destination(state: State, surface: Surface, id: string) {
  const output = state.outputs[surface]
  const assigned = state.program.layers?.timers?.[surface]?.id === id
  const held = state.armed && output.enabled && !output.black && output.frozen
  const frozen = held && output.held_layers?.timers?.[surface]?.id === id
  const template = surface === 'stage' && output.layers?.template
  const missing = template && !template.blocks.some(b => b.source === 'timer')
  const visible = assigned && state.armed && output.enabled && !output.black && !held && !missing
  const note = frozen ? uiText("Кадр удержан") : !assigned ? '' : missing ? uiText("В макете нет блока таймера") :
    held ? uiText("Подготовлен до снятия удержания") : output.black ? uiText("Экран затемнён") : visible ? uiText("На выходе") : uiText("Подготовлен")
  return { assigned, visible, frozen, note }
}

function Destinations({ state, enabled, command, id }: Props & { id: string }) {
  return <div className="timer-destinations" role="group" aria-label={uiText("Показать на")}>
    {surfaces.map(surface => {
      const { assigned, visible, frozen, note } = destination(state, surface, id)
      const action = assigned ? uiText("Снять таймер") : uiText("Показать таймер")
      const Icon = frozen ? Snowflake : visible ? Check : Clock3
      return <button type="button" key={surface} aria-pressed={assigned} data-visible={visible} data-held={frozen}
        aria-description={note} title={[surfaceNames[surface], note, action].filter(Boolean).join(' · ')}
        disabled={!enabled} onClick={() => void command({ action: 'route_timer', surface, timer_id: assigned ? null : id })}>
        {(assigned || frozen) && <Icon size={13} aria-hidden/>}{surfaceNames[surface]}
      </button>
    })}
  </div>
}

const statuses = { running: uiText("Идёт"), paused: uiText("Пауза"), finished: uiText("Завершён"), ready: '' }

function TimerRow({ timer, now, editing, edit, close, cards, expanded, toggle, ...props }: Props & {
  cards: boolean; expanded: boolean; toggle: () => void
  timer: ShowTimer; now: number; editing: boolean; edit: (button: HTMLButtonElement) => void; close: () => void
}) {
  const { enabled, command } = props
  const status = timerStatus(timer, now)
  const running = status === 'running'
  const action = running ? uiText("Пауза") : status === 'paused' ? uiText("Продолжить") : uiText("Старт")
  const control = (operation: 'start' | 'pause' | 'reset') =>
    command({ action: 'timer_control', timer_id: timer.id, operation })
  const text = timerText(timer, now)
  const time = <output aria-live="off">{status === 'ready' && timer.time_of_day != null && uiText("До ")}{text}</output>
  const start = <button type="button" className="timer-toggle" title={action} aria-label={action} disabled={!enabled}
    onClick={() => void control(running ? 'pause' : 'start')}>
    {running ? <Pause size={15} fill="currentColor"/> : <Play size={14} fill="currentColor"/>}
    {(!cards || expanded) && <span>{cards ? action : running ? uiText("Пауза") : uiText("Старт")}</span>}
  </button>
  const routes = cards ? surfaces.flatMap(surface => {
    const { note } = destination(props.state, surface, timer.id)
    return note ? [surfaceNames[surface] + ' · ' + note] : []
  }) : []
  const remaining = Math.max(0, timer.ends_at_ms == null ? timer.remaining_ms : timer.ends_at_ms - now)
  const seconds = timer.time_of_day == null ? Math.ceil(remaining / 1000) : undefined
  const snapshot = [timer.ends_at_ms, timer.remaining_ms, timer.paused_deadline_ms, timer.seconds].join(':')
  const seek = { enabled, command, timerId: timer.id, snapshot }
  const digits = seconds == null ? time : <TimerDigitsButton {...seek} text={text}/>
  return <article className="show-timer" aria-label={timer.name} data-status={status} data-expanded={cards && expanded}>
    <div className="timer-heading">
      {cards && !expanded && start}
      {cards && <button type="button" className="timer-disclosure" title={timer.name}
        aria-label={timer.name} aria-expanded={expanded} onClick={toggle}>
        <strong>{timer.name}</strong><ChevronRight size={14}/>{!expanded && time}
      </button>}
      <button type="button" className="timer-edit" disabled={!enabled} aria-expanded={editing}
        aria-label={uiText("Изменить таймер «") + timer.name + closingQuote} title={timer.name + uiText(" · Время и оформление")}
        onClick={e => editing ? close() : edit(e.currentTarget)}>
        {!cards && <strong>{timer.name}</strong>}<Pencil size={13}/>
      </button>
      {!cards && <><span>{statuses[status]}</span>{digits}</>}
    </div>
    {cards && expanded && <div className="timer-readout">{digits}<span>{statuses[status] || uiText("Готов")}</span></div>}
    {(!cards || expanded) && seconds != null &&
      <TimerSeek {...seek} seconds={seconds} duration={timer.seconds}/>}
    <div className="timer-controls" hidden={cards && !expanded}>
      {(!cards || expanded) && start}
      <button type="button" className="timer-reset" title={uiText("Сбросить отсчёт")} aria-label={uiText("Сброс")} disabled={!enabled}
        onClick={() => void control('reset')}><RotateCcw size={16}/></button>
      <Adjustment id={timer.id} running={running} seconds={seconds} enabled={enabled} command={command}/>
      <Destinations {...props} id={timer.id}/>
    </div>
    {routes.length > 0 && <p className="timer-routes">{routes.map(note => <span key={note}>{note}</span>)}</p>}
    {editing && <TimerForm timer={timer} enabled={enabled} command={command} close={close}/>}
  </article>
}

export function TimerPanel({ cards = false, ...props }: Props & { cards?: boolean }) {
  const { state, command, enabled } = props
  const [editing, edit] = useState<string | null>(null)
  const opener = useRef<HTMLButtonElement | null>(null)
  const add = useRef<HTMLButtonElement>(null)
  const [, tick] = useState(0)
  const timers = state.timers ?? []
  const now = showNow()
  const [selected, select] = useState<string | null | undefined>(() =>
    (timers.find(t => timerStatus(t, now) === 'running') ?? timers[0])?.id)
  const current = selected === null || timers.some(t => t.id === selected) ? selected
    : timers[0]?.id
  const running = timers.some(t => timerStatus(t, now) === 'running')
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => tick(value => value + 1), 200)
    return () => clearInterval(id)
  }, [running])

  function open(id: string, button: HTMLButtonElement) {
    if (editing && !confirm(uiText("Закрыть правку таймера без сохранения?"))) return
    if (id !== 'new') select(id)
    opener.current = button
    edit(id)
  }
  function close() {
    edit(null)
    requestAnimationFrame(() => (opener.current?.isConnected ? opener.current : add.current)?.focus())
  }
  return <section className="timer-panel" data-cards={cards} aria-label={uiText("Таймеры")}>
    <header>
      <h3>{uiText("Таймеры ")}<span>{timers.length}</span></h3>
      {editing !== 'new' && <button ref={add} type="button" disabled={!enabled} aria-label={uiText("Добавить таймер")}
        onClick={e => open('new', e.currentTarget)}><Plus size={16}/>{uiText("Добавить")}</button>}
    </header>
    {editing === 'new' && <TimerForm enabled={enabled} command={command} close={close}/>}
    {!timers.length && editing !== 'new' && <p>{uiText("Добавьте таймер и выберите, где показывать время.")}</p>}
    {timers.map(timer => <TimerRow key={timer.id} timer={timer} now={now} editing={editing === timer.id}
      cards={cards} expanded={current === timer.id} toggle={() => {
        if (editing !== null) {
          if (!confirm(uiText("Закрыть правку таймера без сохранения?"))) return
          edit(null)
        }
        select(current === timer.id ? null : timer.id)
      }}
      edit={button => open(timer.id, button)} close={close} {...props}/>)}
  </section>
}
