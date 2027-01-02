import { uiText } from '../../i18n.ts'
import { AlignCenter, AlignLeft, AlignRight, Move, Type, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal, MoveHorizontal, MoveVertical } from 'lucide-react'
import { useState, type RefObject } from 'react'
import { FramePosition } from './FramePosition'
import { AccentControls } from './AccentControls'
import { CenterControls } from './CenterControls'
import type { SongLayout, TextBox } from '../../protocol'
import type { BoxPatch } from './songObjects'

export interface InspectorProps {
  readOnlyText?: boolean
  autoHeight?: boolean
  layout: SongLayout
  box: TextBox
  index: number
  text: string
  field: RefObject<HTMLTextAreaElement | null>
  disabled: boolean
  previewFont: (font?: string) => void
  change: (patch: BoxPatch, group?: string) => void
}

export function Metric({ label, value, onChange, min, max, symbol, readOnly }: {
  readOnly?: boolean
  symbol?: string | typeof Move; label: string; value: number; onChange: (v: number) => void; min?: number; max?: number
}) {
  const [inputValue, setInputValue] = useState<string | null>(null)
  // Показываем сотые. Нетронутые координаты импорта сохраняют полную точность.
  const Symbol = symbol
  return <label className="metric" title={readOnly ? uiText("Высота подстраивается под текст") : label}>
    {Symbol && typeof Symbol !== 'string' ? <Symbol size={14} /> : <span>{Symbol ?? label}</span>}
    <input aria-label={label} readOnly={readOnly} type="number" step="any" min={min} max={max} required
    value={inputValue ?? (Number(value.toFixed(2)) || value)} onBlur={() => setInputValue(null)}
    onChange={event => {
      const input = event.currentTarget
      setInputValue(input.value)
      if (input.validity.valid) onChange(input.valueAsNumber)
    }} /></label>
}

const alignments = [
  ['left', uiText("По левому краю"), AlignLeft],
  ['center', uiText("По центру"), AlignCenter],
  ['right', uiText("По правому краю"), AlignRight],
] as const

const vertical = [
  ['top', uiText("Сверху"), AlignStartHorizontal],
  ['center', uiText("По центру по высоте"), AlignCenterHorizontal],
  ['bottom', uiText("Снизу"), AlignEndHorizontal],
] as const

export function ObjectInspector({ readOnlyText, layout, autoHeight, box, index, text, field, disabled, change }: Omit<InspectorProps, 'previewFont'>) {
  return <fieldset disabled={disabled} className="object-inspector">
    <label><span className="object-heading"><Type size={14} />{index === 0 ? uiText("Основной текст") : uiText("Текст ") + (index + 1)}</span>
      <textarea readOnly={readOnlyText} ref={field} value={text} rows={3} maxLength={1600} onChange={e => change({ text: e.target.value })} />
    </label>
    <TextAlignment box={box} change={change}/>
    <div className="editor-grid">
      <Metric symbol={MoveVertical} label={uiText("Межстрочный")} value={box.line_height} min={.01} max={8} onChange={line_height => change({ line_height })} />
      <Metric symbol={MoveHorizontal} label={uiText("Интервал, px")} value={box.tracking} onChange={tracking => change({ tracking })} />
    </div>
    <div className="object-heading"><Move size={14} />{uiText("Положение и размер")}</div>
    <PositionFields layout={layout} autoHeight={autoHeight} box={box} index={index} change={change}/>
    <AccentControls box={box} change={change}/>
  </fieldset>
}

export function PositionFields({layout, autoHeight, box, index, change}:
  Pick<InspectorProps, 'layout'|'autoHeight'|'box'|'index'|'change'>) {
  return <>
    <FramePosition layout={layout} box={box} change={change}/>
    <CenterControls layout={layout} index={index} change={change} />
    <div className="frame-angle">
      <Metric label={uiText("Угол, °")} value={box.rotation ?? 0} min={-180} max={180} onChange={rotation => change({rotation})}/>
      <button type="button" className="button" disabled={!box.rotation} onClick={() => change({rotation:0})}>{uiText("Сбросить угол")}</button>
    </div>
    <div className="editor-grid">
      <Metric label="X" value={box.x} onChange={x => change({ x })} />
      <Metric label="Y" value={box.y} onChange={y => change({ y })} />
      <Metric symbol={uiText("Ш")} label={uiText("Ширина")} min={.01} max={32768} value={box.width} onChange={width => change({ width })} />
      <Metric readOnly={autoHeight} symbol={uiText('В', 'height')} label={uiText("Высота")} min={.01} max={32768} value={box.height} onChange={height => change({ height })} />
    </div>
  </>
}

export function TextAlignment({box, change}: Pick<InspectorProps, 'box' | 'change'>) {
  return (
    <div className="editor-grid">
      <div className="object-alignment" role="group" aria-label={uiText("Выравнивание")}>
        {alignments.map(([key, label, Icon]) => <button type="button" key={key} title={label} aria-label={label}
          className="icon-button" aria-pressed={box.align === key} onClick={() => change({ align: key })}><Icon size={16} /></button>)}
      </div>
      <div className="object-alignment" role="group" aria-label={uiText("По высоте")}>
        {vertical.map(([key, label, Icon]) => <button type="button" key={key} title={label} aria-label={label}
          className="icon-button" aria-pressed={box.vertical === key} onClick={() => change({ vertical: key })}><Icon size={16} /></button>)}
      </div>
    </div>
  )
}
