import { uiText } from '../../i18n.ts'
import { Bold, Italic } from 'lucide-react'
import type { LineAccent, TextBox } from '../../protocol'
import { bundledFonts, fontFamily, fontLabel } from '../../display/fonts'
import './accent-controls.css'

export function Font({ value,change }:{ value:string;change:(font:string)=>void }) {
  return <select aria-label={uiText("Шрифт")} value={value} style={{ fontFamily:fontFamily(value) }} onChange={e => change(e.target.value)}>
    {[...new Set([value,...bundledFonts,'Arial','Georgia','Segoe UI'])].map(f =>
      <option key={f} value={f} style={{ fontFamily:fontFamily(f) }}>{fontLabel(f)}</option>)}
  </select>
}

const emphasis = [['bold',uiText("Жирный"),Bold],['italic',uiText("Курсив"),Italic]] as const

export function AccentControls({ box, change }:{box:TextBox;change:(patch:Partial<TextBox>)=>void}) {
  const line = box.line_accent
  const setLine = (patch:Partial<LineAccent>) => change({ line_accent:{
    font:'Lora', bold:false, italic:true, color:'#ffe7b5', scale:100, target:'last', ...line,...patch } })
  return <section className="line-accent">
    <h3>{uiText("Акцент в тексте")}</h3>
    <select aria-label={uiText("Акцент в тексте")} value={line?.target ?? ''} onChange={e =>
      e.target.value ? setLine({ target:e.target.value as LineAccent['target'] }) : change({ line_accent:undefined })}>
      <option value="">{uiText("Без акцента")}</option><option value="first">{uiText("Первая строка")}</option>
      <option value="last">{uiText("Последняя строка")}</option><option value="even">{uiText("Каждая вторая строка")}</option>
      <option value="word">{uiText("Последнее слово")}</option>
    </select>
    {line && <>
      <Font value={line.font} change={font => setLine({ font })}/>
      <div className="scene-pair">
        <label>{uiText("Размер · ")}{line.scale}%<input type="range" min={50} max={180} value={line.scale}
            onChange={e => { if(e.target.value && e.target.validity.valid) setLine({scale:e.target.valueAsNumber}) }}/></label>
        <label className="scene-color">{uiText("Цвет акцента")}<input type="color" value={line.color}
          onChange={e => setLine({ color:e.target.value })}/></label>
      </div>
      <div className="scene-format">{emphasis.map(([k,title,Icon]) =>
        <button type="button" key={k} className="icon-button" title={title+uiText(" · акцент")} aria-pressed={!!line[k]}
          onClick={() => setLine({ [k]:!line[k] })}><Icon size={16}/></button>)}</div>
    </>}
  </section>
}
