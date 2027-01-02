import { uiText } from '../../i18n.ts'
import type { SceneObject, Slide, SlideStyle, TextBox } from '../../protocol'
import { defaults } from '../editor/Effects'
import { standard } from '../editor/songTemplate'
import { defaultStyle } from '../SlideAppearance'
import type { Theme } from '../slideTools'

const shadow = { ...defaults, shadow:{ enabled:true, amount:45, color:'#000000', blur:100 } }

export interface Look extends Partial<TextBox> {
  name:string
  translation:string
  center?:number
}

// Только чистый текст поверх медиафона. Свои варианты оператор собирает в редакторе темы.
export const looks:Look[] = [
  { name:uiText("Классика"), font:'Manrope', size:82, line_height:1.32, translation:'#dfe6f0' },
  { name:uiText("Заглавные"), font:'Montserrat', size:74, caps:true, tracking:2, line_height:1.32, translation:'#dfe6f0' },
  { name:uiText("С засечками"), font:'Lora', size:90, bold:false, line_height:1.32, translation:'#f3e6c8' },
  { name:uiText("Лёгкая"), font:'Manrope', size:84, bold:false, tracking:-1, line_height:1.32, translation:'#dfe6f0' },
  { name:uiText("Крупная"), font:'Roboto Condensed', size:112, line_height:1.12, translation:'#dfe6f0' },
  { name:uiText("Слева"), font:'Manrope', size:80, align:'left', line_height:1.3, translation:'#dfe6f0' },
  { name:uiText("У нижнего края"), font:'Manrope', size:68, center:.8, line_height:1.2, translation:'#dfe6f0' },
]

export function lettering({ name,translation,center,...style }:Look):Partial<TextBox> {
  return { bold:true, italic:false, caps:false, color:'#ffffff', align:'center', line_height:1.15,
    tracking:0, effects:shadow, line_accent:undefined, entrance:undefined, motion_seconds:undefined, motion_loop:false, ...style }
}

export function decoration(kind:SceneObject['kind'], width:number, height:number):SceneObject {
  const text = kind === 'caption'
  const round = kind === 'ellipse' || kind === 'ring'
  const w = round ? height*.25 : width*(text ? .65 : .32)
  const h = kind === 'line' ? 6 : round ? w : height*.12
  return { ...standard(height,false).primary, sizing:undefined, kind, caption:text ? uiText("Надпись") : '',
    rotation:0, stroke:5, radius:0, font:'Manrope', size:width/38, tracking:2,
    width:w, height:h, x:(width-w)/2, y:height*.18-h/2 }
}

export const worship:Theme[] = looks.map(({name}) => ({ name, style:defaultStyle }))
export function worshipStyle(slide:Slide, look:Look) {
  const old = slide.style?.composition
  if (slide.kind !== 'song' || old?.additional.some(b => b.field) || (old?.additional.length ?? 0)>1) return
  const paired = !!old?.additional.length
  const height = old?.height ?? (slide.style?.layout ? 720 : 1080)
  const width = old?.width ?? 1920
  const size = Math.round(look.size! * Math.min(width/1920,height/930))
  const y = height*(look.center ?? .5) - size*(paired ? 1.26 : .58)
  const base = { ...standard(height,paired).primary, balanced:true, sizing:'wrap' as const }
  const primary = { ...base,...lettering(look), width:width*.84, x:width*.08, size, y, height:size*1.16 }
  const second = { ...base, x:primary.x, width:primary.width, y:y+size*1.6, height:size*.88, text:'',
    font:'Manrope', bold:false, size:Math.round(size*.72), color:look.translation, align:primary.align, effects:shadow }
  return { ...defaultStyle, scene:{ objects:[] }, composition:{ width,height,primary,additional:paired ? [second] : [] } }
}

// Меняет стиль всего макета. Свои фигуры остаются.
export function dressLayout(slide:Slide, look:Look, objects:SceneObject[]):SlideStyle {
  const style = slide.style!
  const next = worshipStyle({ ...slide,style:{ ...style,scene:undefined } },look)
  if (next) return { ...next,theme:style.theme,scene:{ objects } }
  const layout = style.composition!
  const { size,align,...letters } = lettering(look)
  return { ...style,scene:{ objects },composition:{ ...layout,primary:{ ...layout.primary,...letters },
    additional:layout.additional.map(b => ({ ...b,text:'',color:look.translation,effects:letters.effects })) } }
}
