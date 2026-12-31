import { AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart, Bold, Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import type { VerseBlock } from '../../protocol'
import { FontPicker } from '../../presentation/editor/FontPicker'

interface Props {
  layout: VerseBlock
  address: boolean
  change: (patch: Partial<VerseBlock>) => void
}

export function NumberField({ label, value, min, max, set }: {
  label: string; value: number; min: number; max: number; set: (value: number) => void
}) {
  const [typing, edit] = useState<string>()
  return <label title={label + ' (' + min + '–' + max + ')'}>{label}
    <input type="number" min={min} max={max} step="1" value={typing ?? value}
      onChange={event => {
        const n = event.target.valueAsNumber
        edit(event.target.value)
        if (Number.isFinite(n)) set(Math.min(max, Math.max(min, Math.round(n))))
      }}
      onBlur={() => edit(undefined)} onKeyDown={event => {
        if (event.key === 'Enter') event.currentTarget.blur()
      }}/>
  </label>
}

export function TemplateFields({ layout: t, change, address }: Props) {
  const background = t.background_enabled !== false
  const minHeight = address ? 6 : 15
  const align = [
    ['left', 'По левому краю', AlignLeft], ['center', 'По центру', AlignCenter], ['right', 'По правому краю', AlignRight],
  ] as const
  const vertical = [
    ['top', 'Сверху', AlignVerticalJustifyStart], ['center', 'По вертикальному центру', AlignVerticalJustifyCenter],
    ['bottom', 'Снизу', AlignVerticalJustifyEnd],
  ] as const

  return <>
    <section>
      <div className="vt-row vt-font">
        <FontPicker value={t.font} onChange={font => change({font})}/>
        <NumberField label="Размер" value={t.size} min={address ? 14 : 18} max={address ? 112 : 160} set={size => change({size})}/>
        <label>Цвет<input type="color" aria-label="Цвет текста" value={t.color}
          onChange={event => change({color: event.target.value})}/></label>
      </div>
      <div className="vt-row vt-icons">
        <button type="button" title="Жирный" aria-label="Жирный" aria-pressed={t.bold}
          onClick={() => change({bold: !t.bold})}><Bold size={16}/></button>
        <div className="vt-group">
          {align.map(([key, title, Icon]) => <button type="button" key={key} aria-label={title}
            title={title} aria-pressed={key === t.align} onClick={() => change({align:key})}><Icon size={16}/></button>)}
        </div>
        <div className="vt-group">
          {vertical.map(([key, title, Icon]) => <button type="button" key={key} aria-label={title}
            title={title} aria-pressed={key === t.vertical} onClick={() => change({vertical:key})}><Icon size={16}/></button>)}
        </div>
      </div>
    </section>
    <section>
      <h3>Положение и размер <small>% экрана</small></h3>
      <div className="vt-row vt-rect">
        <NumberField label="X" min={0} max={80} value={t.x} set={x => change({x, width:Math.min(t.width,100-x)})}/>
        <NumberField label="Y" min={0} max={100-minHeight} value={t.y} set={y => change({y, height:Math.min(t.height,100-y)})}/>
        <NumberField label="Ширина" min={20} max={100} value={t.width}
          set={width => change({width, x:Math.min(t.x,100-width)})}/>
        <NumberField label="Высота" min={minHeight} max={100} value={t.height}
          set={height => change({height, y:Math.min(t.y,100-height)})}/>
      </div>
    </section>
    <section>
      <button type="button" className="vt-toggle" aria-pressed={background}
        aria-label="Фон блока" title={background ? 'Выключить фон' : 'Включить фон'}
        onClick={() => change({background_enabled:!background})}>
        {background ? <Eye size={16}/> : <EyeOff size={16}/>} Фон блока
        <span>{background ? 'Включён' : 'Выключен'}</span>
      </button>
      <div className="vt-row vt-bg">
        <input type="color" disabled={!background} aria-label="Цвет фона" value={t.background}
          onChange={e => change({background:e.target.value})}/>
        <input type="range" disabled={!background} aria-label="Непрозрачность фона" min={0} max={100} value={t.opacity}
          onChange={e => change({opacity:e.target.valueAsNumber})}/>
        <output>{t.opacity}%</output>
      </div>
    </section>
  </>
}
