import { numberLabel, uiText } from '../i18n.ts'
import { useRef, useState } from 'react'
import { ChevronDown, Play, Square, Timer, X } from 'lucide-react'
import type { Autoplay, Slide, State } from '../protocol'

type Props = {
  state: State
  enabled: boolean
  stop: () => void
  selected?: Slide
  play: (id:string, settings:Autoplay) => Promise<boolean>
}

export function DeckAutoplay({ state, enabled, selected, play, stop }: Props) {
  const popup = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)
  const [preset, setPreset] = useState<(Autoplay & { fromStart:boolean }) | null>(null)
  const [seconds, setSeconds] = useState('10')
  const [loop, setLoop] = useState(false)
  const slides = state.plan.filter(s => !s.disabled)
  const first = selected && !selected.disabled ? selected : slides[0]
  const [fromStart, setFromStart] = useState(false)
  const start = fromStart ? slides[0] : first
  const running = !!state.advance_ms
  const [error, fail] = useState('')
  const last = start === slides.at(-1)
  const stopLabel = state.autoplay ? uiText("Остановить автопоказ") : uiText("Остановить автопереход")
  const label = running ? stopLabel : preset ? uiText("Запустить автопоказ в программе") : uiText("Автопоказ презентации")

  function configure() {
    setSeconds(String(preset?.seconds ?? 10))
    setLoop(preset?.loop ?? false)
    setFromStart(preset?.fromStart || (first === slides.at(-1) && !preset?.loop))
    fail('')
    setOpen(true)
    requestAnimationFrame(() => popup.current?.showModal())
  }

  function toggle() {
    if (running) return stop()
    if (!preset || (!preset.fromStart && first === slides.at(-1) && !preset.loop)) return configure()
    const {seconds, loop, fromStart} = preset
    void play((fromStart ? slides[0] : first).id, {seconds, loop})
  }

  return <>
    <span className="auto-controls">
      <button type="button" className="icon-button auto-toggle" aria-label={label} aria-pressed={running}
        title={!running && preset ? label + ' · ' + preset.seconds + uiText(" с") : label}
        disabled={!enabled || (!running && slides.length < 2)}
        onClick={e => { if (running || e.detail < 2) toggle() }}
        onKeyDown={e => { if (e.repeat && e.key === 'Enter') e.preventDefault() }}>
        <Timer size={16}/>
        {running && <Square size={11} fill="currentColor"/>}
      </button>
      {!running && preset && <button type="button" className="icon-button auto-options"
        title={uiText("Настроить автопоказ")} aria-label={uiText("Настроить автопоказ")} disabled={!enabled || slides.length < 2}
        onClick={configure}><ChevronDown size={14}/></button>}
    </span>
    {open && <dialog ref={popup} onClose={() => setOpen(false)} className="slide-settings deck-auto" aria-label={uiText("Автопоказ презентации")}
      onKeyDown={e => e.stopPropagation()} onClick={e => {
        if (e.target === e.currentTarget) popup.current?.close()
      }}>
      <form onKeyDown={e => {
        // Enter при вводе интервала не должен запускать показ в зале.
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault()
      }} onSubmit={async e => {
        e.preventDefault()
        if (!enabled || !start || running || (last && !loop)) return
        const settings = { seconds:Number(seconds), loop }
        if (await play(start.id,settings)) {
          setPreset({ ...settings, fromStart })
          popup.current?.close()
        } else fail(uiText("Не удалось запустить показ. Проверьте связь и текущую презентацию."))
      }}>
        <header><strong>{uiText("Автопоказ")}</strong><span>{state.title}</span>
          <button type="button" aria-label={uiText("Закрыть")} className="icon-button" onClick={() => popup.current?.close()}><X size={16}/></button>
        </header>
        <div className="slide-fields">
          <label>{uiText("Интервал, с")}<input type="number" min="1" max="86400" required value={seconds}
            onChange={e => setSeconds(e.target.value)}/></label>
          <div className="show-intervals">{[5,10,15,20].map(n =>
            <button key={n} type="button" className="button" aria-pressed={String(n)===seconds}
              onClick={() => setSeconds(String(n))}>{n}{uiText(" с")}</button>)}</div>
          {first && first !== slides[0] && <label>{uiText("Начать")}<select value={fromStart ? 'first' : 'selected'}
            onChange={e => setFromStart(e.target.value === 'first')}>
            <option value="first">{uiText("С начала")}</option>
            <option value="selected">{uiText('Со слайда ') + numberLabel}{state.plan.indexOf(first)+1}</option>
          </select></label>}
          <label className="cue-check"><input type="checkbox" checked={loop} onChange={e => setLoop(e.target.checked)}/>{uiText("Повторять по кругу")}</label>
          <small>{last && !loop ? uiText("Выбран последний слайд. Выберите начало или включите повтор.") :
            uiText("Только эта презентация. Сработают действия слайдов. Общий интервал заменяет их таймеры на время показа.")}</small>
        </div>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" className="button" onClick={() => popup.current?.close()}>{uiText("Отмена")}</button>
          <button className="button primary" disabled={!enabled || running || slides.length < 2 || (last && !loop)}>
            <Play size={14}/>{uiText("Запустить в программе")}</button>
        </footer>
      </form>
    </dialog>}
  </>
}
