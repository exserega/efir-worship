import type { Slide, TextBox, TextEffect, TextEffects, TextFormat } from '../../protocol'
import { clearOverrides } from '../../display/textRuns'
import { defaultStyle } from '../SlideAppearance'
import type { FormatText } from '../libraryProtocol'
import { defaults } from './Effects'

export type EffectName = 'outline' | 'shadow' | 'background'
export type Edits = Pick<FormatText, 'properties' | EffectName>

export function changeEffect<T extends TextEffect>(previous:T, next:T, touched:Partial<T> = {}) {
  const result = {...touched}
  for (const key of Object.keys(next) as (keyof T)[]) {
    if (previous[key] !== next[key]) result[key] = next[key]
  }
  return result
}

function mergeEffects(current: TextEffects | undefined | null, patch: Edits) {
  const base = current ?? defaults
  return {...base, outline:{...base.outline,...patch.outline},
    shadow:{...base.shadow,...patch.shadow}, background:{...base.background,...patch.background}}
}

export function formatSample(original:Slide, target:number, patch:Edits) {
  const style = {...(original.style ?? defaultStyle)}
  const layout = style.composition
  const {properties} = patch
  const effects = !!(patch.outline || patch.shadow || patch.background)
  function update<T extends TextBox>(box:T, index:number):T {
    if (box.hidden || (target !== -1 && target !== index)) return box
    return {...box,...properties, runs:clearOverrides(box.runs,properties),
      effects:effects ? mergeEffects(box.effects,patch) : box.effects}
  }
  if (layout) {
    style.composition = {...layout, primary:update(layout.primary,0),
      additional:layout.additional.map((box,i) => update(box,i+1))}
  } else {
    if (target <= 0) {
      style.body_format = {...style.body_format,...properties}
      if (effects) style.effects = mergeEffects(style.effects,patch)
    }
    if (target !== 0) {
      style.label_format = {...style.label_format,...properties}
      if (effects) style.label_format.effects = mergeEffects(style.label_format.effects,patch)
    }
  }
  return {...original,style}
}

// Значения нужны только инструментам. Сам образец всегда рисует исходный шаблон.
export function sampleBlocks(slide:Slide) {
  const style = slide.style ?? defaultStyle
  const layout = style.composition
  if (layout) return [{...layout.primary,text:slide.text},...layout.additional]
  const wide = slide.kind === 'song' && !!style.layout
  const title = slide.kind === 'title'
  const scale = {small:.82,normal:1,large:1.2}[style.scale]
  const black = style.theme === 'black'
  const sand = style.theme === 'sand'
  const common: TextBox = {
    x:0,y:0,width:1920,height:1080, font:style.font ?? 'Segoe UI',
    color:black ? '#ffffff' : sand ? '#39392d' : title ? '#e1e4ce' : '#f6f1df',
    size:style.text_size ?? Math.round((title ? 58 : slide.text.length > 180 ? 48 : 88) * scale),
    bold:!!style.bold, caps:false, align:style.align, vertical:style.vertical ?? 'center',
    line_height:1.24, tracking:0,
  }
  const preset:TextFormat = wide ? {font:'Druk Wide Cyr',size:60,color:'#ffffff',bold:false,
    caps:true,align:'center',vertical:'bottom',line_height:.975,tracking:-3} : {}
  const body = {...common,...preset,...style.body_format,effects:style.effects,text:slide.text}
  if (slide.kind === 'song' || (!title && !slide.reference && style.theme === 'black')) return [body]
  const label = {...common, font:style.font ?? (title ? 'Georgia' : common.font), bold:false,
    size:title ? Math.round(144*scale) : 51, color:black ? '#ffffff' : sand ? (title ? '#25251b' : '#39392d') : title ? '#f6f1df' : '#d9e0bd',
    line_height:title ? 1.05 : 1.2,...style.label_format,text:title ? slide.title : slide.reference || slide.title}
  return [body,label]
}
