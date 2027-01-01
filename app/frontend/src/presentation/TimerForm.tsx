import { uiText, uiLocale } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { confirmRemoval } from '../transport/usage'
import { Check, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { protectionHint, useProtected } from './serviceGuard'
import { TimerSample } from './TimerSample'
import { clock, defaultTimerStyle, timerText } from '../display/TimerReadout'
import type { Command, ShowTimer, TimerStyle } from '../protocol'

interface Props {
  timer?: ShowTimer
  enabled: boolean
  command: (c: Command) => Promise<boolean>
  close: () => void
}

const positions: Record<TimerStyle['position'], string> = {
  'top-left': uiText("Сверху слева"), 'top-center': uiText("Сверху по центру"), 'top-right': uiText("Сверху справа"),
  'middle-left': uiText("По центру слева"), 'middle-center': uiText("По центру"), 'middle-right': uiText("По центру справа"),
  'bottom-left': uiText("Снизу слева"), 'bottom-center': uiText("Снизу по центру"), 'bottom-right': uiText("Снизу справа"),
}

export function TimerForm({ timer, command, enabled, close }: Props) {
  const locked = useProtected()
  const [name, setName] = useState(timer?.name ?? '')
  const [seconds, setSeconds] = useState(timer?.seconds ?? 240)
  const [until, setUntil] = useState(timer?.time_of_day == null ? '' : clock(timer.time_of_day))
  const [byClock, setByClock] = useState(Boolean(until))
  const [style, setStyle] = useState(timer?.style ?? defaultTimerStyle)
  const [h, m, s = 0] = until.split(':').map(Number)
  const time = byClock && until ? h * 3600 + m * 60 + s : null
  const reset = timer && (seconds !== timer.seconds || time !== (timer.time_of_day ?? null))
  const example = timer && !reset ? timer : {
    name, id: '', seconds, time_of_day: time, remaining_ms: seconds * 1000, ends_at_ms: null,
  }

  async function remove() {
    if (timer && await confirmRemoval(uiText("Удалить таймер «") + timer.name + uiText("» со всех выходов?"), 'timer', timer.id) &&
      await command({ action: 'timer_control', timer_id: timer.id, operation: 'delete' })) close()
  }

  return <form className="timer-form" onKeyDown={event => {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close() }
  }} onSubmit={async e => {
    e.preventDefault()
    if (!enabled || !name.trim()) return
    if (await command({ action: 'save_timer', timer_id: timer?.id ?? crypto.randomUUID(),
      name: name.trim(), seconds, time_of_day: time, style })) close()
  }}>
    <label>{uiText("Название таймера")}<input autoFocus maxLength={100} required value={name} onChange={e => setName(e.target.value)}/></label>
    <div className="timer-fields">
      <label>{uiText("Режим")}<select value={byClock ? 'clock' : 'duration'} onChange={e => {
        setByClock(e.target.value === 'clock')
        if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400) setSeconds(timer?.seconds ?? 240)
      }}>
        <option value="duration">{uiText("Отсчёт")}</option><option value="clock">{uiText("До времени")}</option>
      </select></label>
      {byClock ? <label>{uiText("До времени суток")}<input type="time" step={1} required value={until} onChange={e => setUntil(e.target.value)}/></label>
        : <label>{uiText("Длительность, сек")}<input type="number" min={1} max={86400} required value={seconds || ''}
          onChange={e => setSeconds(e.target.valueAsNumber || 0)}/></label>}
    </div>
    <div className="timer-appearance">
      <div>
        <span>{uiText("Положение")}</span>
        <div role="group" aria-label={uiText("Положение в кадре")} className="timer-positions">
          {(Object.keys(positions) as TimerStyle['position'][]).map(position =>
            <button type="button" key={position} title={positions[position]} aria-label={positions[position]}
              aria-pressed={!style.offset && style.position === position} onClick={() => setStyle({ ...style, position, offset: undefined })}>
              {!style.offset && style.position === position ? <Check size={15}/> : <span/>}
            </button>)}
        </div>
      </div>
      <TimerSample text={timerText(example, showNow())} style={style} onChange={setStyle}/>
    </div>
    <span className="timer-move-hint">{uiText("Двигайте за цифры, меняйте размер за уголки.")}</span>
    <div className="timer-look">
      <label>{uiText("Размер")}<input type="range" min={3} max={10} step={0.1} value={style.size}
        aria-label={uiText("Размер")} aria-valuetext={style.size.toLocaleString(uiLocale) + uiText("% ширины кадра")}
        onChange={e => setStyle({ ...style, size: e.target.valueAsNumber })}/>
        <span className="timer-size" title={uiText("От ширины кадра")}>{style.size.toLocaleString(uiLocale)}%</span>
      </label>
      <label><input type="checkbox" checked={style.background}
        onChange={e => setStyle({ ...style, background: e.target.checked })}/>{uiText("Фон цифр")}</label>
    </div>
    {reset && <p>{uiText("Изменение времени сбросит отсчёт. Для поправки на ходу используйте − и +.")}</p>}
    <div className="timer-actions">
      {timer && <button type="button" className="timer-delete" title={locked ? protectionHint : uiText("Удалить таймер")} disabled={!enabled || locked}
        aria-label={uiText("Удалить ") + timer.name} onClick={() => void remove()}><Trash2 size={15}/></button>}
      <button type="button" onClick={close}>{uiText("Отмена")}</button>
      <button className="timer-save" disabled={!enabled || !name.trim()}>{timer ? uiText("Сохранить") : uiText("Добавить таймер")}</button>
    </div>
  </form>
}
