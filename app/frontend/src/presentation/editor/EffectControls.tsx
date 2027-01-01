import { uiText } from '../../i18n.ts'
import { Minus, Pipette, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

export function Amount({ name, effect, value, min = 1, max = 100, change }: {
  name: string; effect: string; value: number; min?: number; max?: number; change: (value: number) => void
}) {
  const label = name + ' · ' + effect
  const [draft, set] = useState<string>()
  return <div className="fx-amount">
    <span>{name}</span>
    <input aria-label={label} type="range" min={min} max={max} value={value}
      onChange={event => change(event.target.valueAsNumber)} />
    <div className="fx-step">
      <button type="button" aria-label={uiText("Уменьшить · ") + label} disabled={value <= min}
        onClick={() => change(value - 1)}><Minus size={13}/></button>
      <input type="number" min={min} max={max} aria-label={uiText("Значение · ") + label} value={draft ?? value}
        onChange={event => {
          set(event.target.value)
          if (event.target.value && event.target.validity.valid) change(event.target.valueAsNumber)
        }} onBlur={() => set(undefined)} onKeyDown={event => {
          if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() }
        }}/>
      <button type="button" aria-label={uiText("Увеличить · ") + label} disabled={value >= max}
        onClick={() => change(value + 1)}><Plus size={13}/></button>
    </div>
  </div>
}

type Picker = new () => { open(options: { signal: AbortSignal }): Promise<{ sRGBHex: string }> }

export function EffectColor({ name, color, change }: { name: string; color: string; change: (value: string) => void }) {
  const EyeDropper = (window as Window & { EyeDropper?: Picker }).EyeDropper
  const controller = useRef<AbortController | null>(null)
  const [error, setError] = useState(false)
  useEffect(() => () => controller.current?.abort(), [])
  async function pick() {
    if (!EyeDropper) return
    setError(false)
    const task = new AbortController()
    controller.current = task
    try {
      const result = await new EyeDropper().open({ signal: task.signal })
      if (!task.signal.aborted) change(result.sRGBHex)
    } catch (error) {
      if (!task.signal.aborted && !(error instanceof DOMException && error.name === 'AbortError')) setError(true)
    }
  }
  return <>
    <div className="fx-color">
      <span>{uiText("Цвет")}</span>
      <label>
        <input type="color" aria-label={uiText("Цвет · ") + name} value={color} onChange={e => change(e.target.value)} />
        {color.toUpperCase()}
      </label>
      {EyeDropper && <button type="button" className="icon-button" title={uiText("Взять цвет с экрана")}
        aria-label={uiText("Пипетка · ") + name} onClick={pick}><Pipette size={16}/></button>}
    </div>
    {error && <small role="alert">{uiText("Пипетка недоступна. Нажмите на образец цвета.")}</small>}
  </>
}
