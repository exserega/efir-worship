import { uiText } from '../../i18n.ts'
import type { ReactNode } from 'react'
import { Blend, ChevronDown, Contrast, SquareDashed, WandSparkles } from 'lucide-react'
import type { TextEffects } from '../../protocol'

export const defaults: TextEffects = {
  outline: { enabled: false, color: '#151821', amount: 35 },
  shadow: { enabled: false, color: '#000000', amount: 60 },
  background: { enabled: false, color: '#111827', amount: 65 },
}

const tools = [
  ['outline', uiText("Контур"), uiText("Толщина"), SquareDashed],
  ['shadow', uiText("Тень"), uiText("Размер"), Blend],
  ['background', uiText("Подложка"), uiText("Непрозрачность"), Contrast],
] as const

export function Effects({ value, change, children }: {
  value?: TextEffects | null
  change: (value: TextEffects, group?: string) => void
  children?: ReactNode
}) {
  const effects = value ?? defaults
  const count = tools.filter(([key]) => effects[key].enabled).length
  return <details className="text-effects">
    <summary><WandSparkles size={16} />{uiText("Эффекты")}{count > 0 && <span>{count}</span>}<ChevronDown size={15} /></summary>
    {children}
    {tools.map(([key, label, metric, Icon]) => {
      const effect = effects[key]
      return <div key={key} className="effect-row" data-effect={key}>
        <button type="button" aria-pressed={effect.enabled} onClick={() => change({
          ...effects, [key]: { ...effect, enabled: !effect.enabled },
        })}><Icon size={16} />{label}<i /></button>
        {effect.enabled && <div className="effect-settings">
          <input type="color" aria-label={uiText("Цвет · ") + label} value={effect.color}
            onChange={e => change({ ...effects, [key]: { ...effect, color: e.target.value } }, key + '-color')} />
          <input type="range" aria-label={metric + ' · ' + label} value={effect.amount} min={1} max={100}
            onChange={e => change({ ...effects, [key]: { ...effect, amount: e.target.valueAsNumber } }, key)} />
          <output>{effect.amount}%</output>
        </div>}
      </div>
    })}
  </details>
}
