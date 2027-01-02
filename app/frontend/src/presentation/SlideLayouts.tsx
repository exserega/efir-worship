import { closingQuote, uiText } from '../i18n.ts'
import { useMemo, useState } from 'react'
import type { Slide, SongLayout, TextBox } from '../protocol'
import { SlideContent } from '../display/SlideContent'
import { freeLayout } from './editor/FreeLayout'
import { newLayout, slideRatio } from './editor/songObjects'
import { defaultStyle } from './SlideAppearance'
import { builtins, themeFor, type Presets } from './slideTools'
import { matching } from './themes/layouts'

type Position = Pick<TextBox, 'x'|'y'|'width'|'height'|'align'|'vertical'>
export type SavedLayout = { name:string; positions:Position[] }

// Only relative geometry is saved. Text, fields, fonts and run overrides belong to the recipient.
function capture(layout:SongLayout) {
  return [layout.primary,...layout.additional].map(({x,y,width,height,align,vertical}) => ({
    x:x/layout.width, y:y/layout.height, width:width/layout.width, height:height/layout.height, align, vertical,
  }))
}

function variants(count:number):SavedLayout[] {
  const row = (y:number,height:number,align:TextBox['align']='center'): Position =>
    ({x:.05,y,width:.9,height,align,vertical:'center'})
  const stack = (top:number,space:number) => Array.from({length:count},(_,i) => row(top+i*space/count, space/count))
  return [
    {name:uiText("По центру"),positions:stack(.10,.80)},
    {name:uiText("Вверху"),positions:stack(.04,.52)},
    {name:uiText("Внизу"),positions:stack(.44,.52)},
    {name:uiText("Слева"),positions:stack(.08,.84).map(p => ({...p,align:'left' as const}))},
    ...(count === 2 ? [
      {name:uiText("Две колонки"),positions:[{...row(.06,.88),width:.43},{...row(.06,.88),x:.52,width:.43}]},
      {name:uiText("Заголовок и текст"),positions:[row(.31,.62),row(.04,.25)]},
    ] : []),
  ]
}

function placed(layout:SongLayout, positions:Position[]) {
  function frame<T extends TextBox>(box:T, index:number) {
    const p = positions[index]
    return { ...box, ...p, x:p.x*layout.width, y:p.y*layout.height, width:p.width*layout.width,
      height:p.height*layout.height, sizing:undefined }
  }
  return { ...layout, primary:frame(layout.primary,0), additional:layout.additional.map((box,i) => frame(box,i+1)) }
}

export function SlideLayouts({ original, item, change, presets, store }: {
  original:Slide; item:Slide; change:(slide:Slide)=>void; presets:Presets; store:(p:Presets)=>boolean
}) {
  const [name, rename] = useState('')
  const [chosen, choose] = useState('')
  const [themeIndex, select] = useState(-1)
  const layout = useMemo(() => {
    const style = original.style ?? defaultStyle
    return style.composition ?? (original.kind === 'song' ? newLayout(style, original.text) : freeLayout(original,style))
  },[original])
  const count = layout.additional.length + 1
  const choices = variants(count)
  const taken = [...choices,...presets.layouts].some(p => p.name.toLowerCase() === name.trim().toLowerCase())
  const themes = [...builtins,...presets.theme.flatMap(theme => {
    const variant = matching(theme,original)
    return variant ? [{...variant,name:theme.name}] : []
  })]
  const style = item.style ?? defaultStyle
  function apply(positions:Position[]) {
    return { ...item, style:{ ...style, composition:placed(style.composition ?? layout, positions) } }
  }
  return <div className="layout-choices">
    <div>
      <div className="layout-grid">
        {[...choices,...presets.layouts].map(p => <button type="button" key={p.name} disabled={p.positions.length !== count}
          title={p.positions.length !== count ? uiText("Нужно блоков текста · ") + p.positions.length : p.name}
          aria-pressed={chosen === p.name} onClick={() => { choose(p.name); change(apply(p.positions)) }}>
          {p.positions.length === count && <span aria-hidden="true" className="theme-sample" style={{aspectRatio:slideRatio(item)}}>
            <SlideContent material={apply(p.positions)}/></span>}
          {p.name}
        </button>)}
      </div>
      <label>{uiText("Сохранить расположение блоков")}<input placeholder={uiText("Название макета")} maxLength={60} value={name}
        onChange={e => rename(e.target.value)}/></label>
      {taken && <small>{uiText("Название уже используется")}</small>}
      <button type="button" className="button" disabled={!name.trim() || taken} onClick={() => {
        const saved = { name:name.trim(), positions:capture(style.composition ?? layout) }
        if (store({...presets,layouts:[...presets.layouts,saved]})) { choose(saved.name); rename('') }
      }}>{uiText("Добавить в мои макеты")}</button>
      {presets.layouts.map(p => <button key={p.name} className="remove-layout" type="button" onClick={() => {
        store({...presets,layouts:presets.layouts.filter(x => x !== p)})
      }}>{uiText("Удалить макет «")}{p.name}{closingQuote}</button>)}
    </div>
    <section>
      <label>{uiText("Тема")}<select value={themeIndex} onChange={e => {
        const index = Number(e.target.value)
        select(index)
        const source = chosen ? { ...original,style:{...original.style ?? defaultStyle,composition:style.composition} } : original
        change(index < 0 ? source : themeFor(source,themes[index],index >= builtins.length,presets.withMedia))
      }}>
        <option value={-1}>{uiText("Исходная")}</option>
        {themes.map((theme,i) => <option value={i} key={i}>{theme.name}</option>)}
      </select></label>
      <div className="theme-sample" style={{aspectRatio:slideRatio(item)}}><SlideContent material={item}/></div>
      <small>{uiText("Макет меняет расположение блоков. Текст сохраняется. Для двух колонок нужен второй блок, например перевод.")}</small>
      <button type="button" className="button" onClick={() => { change(original); choose(''); select(-1) }}>{uiText("Вернуть исходный вид")}</button>
    </section>
  </div>
}
