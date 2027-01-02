import { uiText } from '../../i18n.ts'
import type { LineAccent, SceneObject, Slide, SlideStyle, TextAccent, TextBox, TextEffects } from '../../protocol'
import { defaults } from '../editor/Effects'
import { standard } from '../editor/songTemplate'
import { defaultStyle } from '../SlideAppearance'
import type { Theme } from '../slideTools'

const shadow = { ...defaults, shadow:{ enabled:true, amount:46, color:'#08091b', blur:92 } }
const accent = (kind:TextAccent['kind'], color:string, amount:number):TextEffects =>
  ({ ...shadow, accent:{ kind,color,amount } })
const line = (target:LineAccent['target'], font:string, color:string, scale:number, italic=false):LineAccent =>
  ({ target,font,color,scale,italic,bold:false })

export interface Look extends Partial<TextBox> {
  name:string
  translation:string
  center?:number
  anchor?:number
  stripe?:boolean
}

export const looks:Look[] = [
  { name:uiText("Мараната"), font:'Oswald', size:98, caps:true, tracking:2, line_height:1.18,
    line_accent:line('even','Playfair Display','#ffe4ae',96,true), translation:'#ffe4ae' },
  { name:uiText("Дыхание"), font:'Manrope', size:82, tracking:-1.6, line_height:1.16,
    line_accent:line('word','Caveat','#9effec',142), translation:'#baffef' },
  { name:uiText("Импульс"), font:'Unbounded', size:69, caps:true, tracking:-2, line_height:1.16,
    effects:accent('echo','#6454ff',42), translation:'#d7cdff' },
  { name:uiText("Села"), font:'Lora', size:87, italic:true, bold:false, line_height:1.24, color:'#fff8e7',
    line_accent:line('first','Montserrat','#ffe5b6',69), translation:'#ffe5b6' },
  { name:uiText("Пульс"), font:'Roboto Condensed', size:100, caps:true, italic:true, tracking:-1,
    effects:accent('split','#ff495e',23), translation:'#abfff7' },
  { name:uiText("Свет"), font:'Onest', size:78, caps:true, tracking:6, bold:false,
    effects:accent('neon','#62beff',50), translation:'#c6eeff' },
  { name:uiText("Горизонт"), stripe:true, font:'Golos Text', size:74, align:'left', center:.72, tracking:-1,
    line_accent:line('even','Golos Text','#e2f0ff',90), translation:'#a9d9ff' },
  { name:uiText("Голос"), font:'Oswald', size:96, caps:true, tracking:3, effects:accent('offset','#ffffff',30),
    color:'#ff8a52', translation:'#ffc6a8' },
  { name:uiText("В эфире"), font:'Montserrat', size:62, center:.8, line_height:1.22,
    effects:{ ...shadow, background:{ enabled:true, color:'#080a10', amount:76, spread:36, radius:6 } },
    translation:'#ffe0a7' },
  { name:uiText("Начало"), font:'Sofia Sans Extra Condensed', size:115, caps:true, tracking:1.4,
    align:'left', anchor:0, center:.19, line_height:1.04, entrance:'messages', translation:'#ffdda6',
    line_accent:line('even','Sofia Sans','#ffdda6',58) },
  { name:uiText("Письмо"), font:'Noto Serif Display', size:79, italic:true, bold:false, center:.33,
    align:'left', line_accent:line('word','Bad Script','#f8cc86',123), translation:'#f8cc86' },
  { name:uiText("Вестник"), font:'Commissioner', size:67, center:.77, align:'left', entrance:'messages',
    motion_seconds:3, effects:{ ...shadow, background:{ enabled:true, color:'#101728',amount:87,spread:60,radius:20 } },
    translation:'#82ebce' },
  { name:uiText("Ритм"), font:'Yanone Kaffeesatz', size:107, tracking:3, caps:true, entrance:'words',
    color:'#fff7d3', translation:'#d8fae5' },
  { name:uiText("Бегущая строка"), font:'Finlandica', size:66, center:.86, entrance:'ticker_left', motion_loop:true,
    motion_seconds:14, translation:'#b5f4fa' },
  { name:uiText("Перспектива"), font:'Zen Kaku Gothic New', size:76, color:'#ffe29a', entrance:'crawl',
    motion_seconds:20, motion_loop:true, translation:'#fff0bf' },
]

export function lettering({ name,translation,center,anchor,stripe,...style }:Look):Partial<TextBox> {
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
  const objects:SceneObject[] = []
  if (look.stripe) objects.push({ ...decoration('rect',width,height), x:width*.055,
    y:height*.58, width:width*.005, height:height*.28, color:look.translation })
  return { ...defaultStyle, scene:{ objects }, composition:{ width,height,primary,additional:paired ? [second] : [] } }
}

// Меняет стиль всего макета. Свои фигуры остаются, украшение прежнего стиля уходит вместе с ним.
export function dressLayout(slide:Slide, look:Look, objects:SceneObject[]):SlideStyle {
  const style = slide.style!
  const bare = { ...slide,style:{ ...style,scene:undefined } }
  const same = (a:SceneObject, b:SceneObject) => (['kind','x','y','width','height','color'] as const).every(k => a[k] === b[k])
  const stock = looks.flatMap(l => worshipStyle(bare,l)?.scene?.objects ?? [])
  const kept = objects.filter(o => !stock.some(s => same(o,s)))
  const next = worshipStyle(bare,look)
  if (next) return { ...next,theme:style.theme,scene:{ objects:[...next.scene!.objects,...kept] } }
  const layout = style.composition!
  const { size,align,...letters } = lettering(look)
  return { ...style,scene:{ objects:kept },composition:{ ...layout,primary:{ ...layout.primary,...letters },
    additional:layout.additional.map(b => ({ ...b,text:'',color:look.translation,effects:letters.effects })) } }
}
