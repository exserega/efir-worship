import { uiText } from '../i18n.ts'
import { transitions } from './types'
import type { Prop } from './types'

export function PropSettings({ item, update }: { item: Prop; update: (value: Partial<Prop>) => void }) {
  return <>
    <h3>{uiText("Показ")}</h3>
    <div className="stage-icons">
      {(['audience','obs'] as const).map(target => {
        const on = item.targets.includes(target)
        return <button key={target} aria-pressed={on} disabled={on && item.targets.length === 1}
          onClick={() => update({targets:on ? item.targets.filter(t => t !== target) : [...item.targets,target]})}>
          {target === 'audience' ? uiText("Зал") : 'OBS'}
        </button>
      })}
    </div>
    <label>{uiText("Переход")}<select value={item.transition} onChange={e => update({transition:e.target.value as Prop['transition']})}>
      {Object.entries(transitions).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select></label>
    {item.transition !== 'cut' && item.transition !== 'instant' && <label>{uiText("Длительность · ")}{item.duration_ms}{uiText(" мс")}
      <input type="range" min={100} max={5000} step={100} value={item.duration_ms}
        onChange={e => update({duration_ms:+e.target.value})}/></label>}
    <label>{uiText("Автоочистка, сек")}<input type="number" min={0} max={86400} value={item.seconds || ''} placeholder={uiText("Вручную")}
      onChange={e => update({seconds:Math.min(86400, Math.max(0, Math.round(+e.target.value)))})}/></label>
  </>
}
