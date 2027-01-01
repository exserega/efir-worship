import { uiText } from '../../i18n.ts'
import { kindNames, type SceneObject, type Slide, type SongLayout, type TextBox } from '../../protocol'
import { fillLayout } from '../../display/outputStyle'
import { label } from '../languages/types'
import { fitThemeText } from '../editor/songStack'
import { fitText } from '../editor/textFit'
import { typography } from '../editor/songStyles'
import { capture, expanded, layouts, structure } from './layouts'
import type { Theme, ThemeLayout } from '../slideTools'
import { decoration, looks, worship, worshipStyle } from './worship'

export const names = { caption:uiText("Надпись"), rect:uiText("Плашка"), ellipse:uiText("Эллипс"), frame:uiText("Рамка"), ring:uiText("Кольцо"), line:uiText("Линия") }
export type Layer = TextBox | SceneObject
export type Words = Record<number,string>

export function fromSlide(slide:Slide) {
  const item = capture(expanded(slide))
  // Медиа показа остаются в плане, примерка фона ничего не назначает.
  return { ...item, media:undefined, style:{ ...item.style, scene:item.style.scene ?? {objects:[]}, theme:'original' as const } }
}

export function start(theme:Theme | undefined, slide:Slide, slides:Slide[]) {
  const look = theme && looks[worship.indexOf(theme)]
  if (look) {
    const first = fromSlide(slide)
    const layout = first.style.composition!
    const second = { ...layout.primary, text:'', y:layout.height*.65 }
    return [layout.additional.length > 0, !layout.additional.length].map(paired => {
      const composition = { ...layout, additional:paired ? [second] : [] }
      return { ...first, pair:undefined, style:worshipStyle({ ...slide, style:{ ...first.style,composition } },look)! }
    })
  }
  if (!theme) return [fromSlide(slide)]
  return layouts(theme).map(item => {
    if (item.style.composition || item.kind === 'scripture') return item
    const example = slides.find(s => s.kind === item.kind) ?? slide
    return { ...item, kind:item.kind ?? example.kind,
      style:expanded({ ...example,kind:item.kind ?? example.kind,style:item.style }).style! }
  })
}

export function example(item:ThemeLayout, slides:Slide[], selected:Slide, words?:Words) {
  const possible = [selected,...slides].filter(s => s.kind === item.kind)
  const same = possible.find(s => structure(capture(expanded(s))) === structure(item))
  const base = same ?? possible.find(s => (s.style?.composition?.additional.length ?? 0) ===
    (item.style.composition?.additional.length ?? 0))
  const composition = item.style.composition
  let result:Slide
  if (base || !composition) result = expanded(base ?? selected)
  else {
    const additional = composition.additional.map(b => ({ ...b,text:b.field ? uiText("Название") : uiText("Вторая строка") }))
    result = { ...selected, kind:item.kind!, text:selected.text || uiText("Текст слайда"),
      style:{ ...item.style,composition:{ ...composition,additional } } }
  }
  const layout = result.style?.composition
  if (!layout) return result
  // Тему правим без личных настроек слайда: закрепления, скрытия и цвета отдельных слов.
  const block = <T extends TextBox>(b:T):T => ({ ...b,runs:undefined,pinned:undefined,hidden:undefined })
  return { ...result, text:words?.[0] ?? result.text, style:{ ...result.style!, composition:{ ...layout,
    primary:block(layout.primary),
    additional:layout.additional.map((b,i) => ({ ...block(b),text:words?.[i+1] ?? b.text })) } } }
}

export function sceneSlide(item:ThemeLayout, source:Slide):Slide {
  const template = item.style.composition
  if (!template) return { ...source,style:item.style }
  const layout = fillLayout(template,source.style?.composition)
  const composition = fitThemeText(source,layout)
  return { ...source,style:{ ...item.style,composition } }
}

export function layoutName({ kind,pair,style }:ThemeLayout) {
  const count = (style.composition?.additional.length ?? 0)+1
  const blocks = count+(count === 1 ? uiText(" блок") : count < 5 ? uiText(" блока") : uiText(" блоков"))
  return kindNames[kind!]+' · '+(pair ? pair.split('-').map(label).join(uiText(" и ")) : blocks)
}

export function labelOf(box:Layer, i:number) {
  if ('kind' in box) return box.caption || names[box.kind]
  return i ? uiText("Текст ") + (i+1) : uiText("Основной текст")
}

// Холст редактора работает с одним списком рамок. Фигуры идут после текстов,
// но нажатие попадает сначала в текст, как и видно на кадре.
export function frames(layout:SongLayout, objects:SceneObject[]):SongLayout {
  return { ...layout, primary:{ ...layout.primary,layer:20 }, additional:[
    ...layout.additional.map(b => ({ ...b,layer:20 })),
    ...objects.map((o,i) => ({ ...o,text:o.caption,layer:Math.min(i,19) })),
  ] }
}

const equal = (a:object, b:object) => JSON.stringify(a) === JSON.stringify(b)

/** Переносит правку с холста в тему. `before` — рамки того же образца до правки. */
export function withFrames(item:ThemeLayout, before:SongLayout, next:SongLayout):ThemeLayout {
  const template = item.style.composition!
  const objects = item.style.scene?.objects ?? []
  const count = template.additional.length
  function own<T extends TextBox>(source:T, from:TextBox, to:TextBox):T {
    // Слова, видимость и порядок принадлежат слайду. В тему идут место и оформление.
    const box = { ...source,...to,runs:source.runs,hidden:source.hidden,layer:source.layer,pinned:source.pinned }
    if ('text' in source) Object.assign(box,{ text:source.text })
    if (source.sizing) return box
    // Свободная область могла вырасти под образец. При переносе сохраняем её размер.
    if (to.width === from.width && to.height === from.height) {
      return { ...box,x:source.x+to.x-from.x,y:source.y+to.y-from.y,width:source.width,height:source.height }
    }
    return box
  }
  const texts = [before.primary,...before.additional.slice(0,count)]
  const moved = [next.primary,...next.additional.slice(0,count)]
  const composition = equal(texts,moved) ? template : { ...template,
    primary:own(template.primary,texts[0],moved[0]),
    additional:template.additional.map((b,i) => own(b,texts[i+1],moved[i+1])) }
  const scene = { objects:objects.map((o,i) => {
    const { text:_text,layer:_layer,field:_field,...box } = next.additional[count+i]
    return { ...o,...box,layer:o.layer } as SceneObject
  }) }
  return { ...item,style:{ ...item.style,composition,scene } }
}

/** Шрифт, цвет и эффекты текущего макета для тех же блоков остальных макетов. */
export function spreadStyle(items:ThemeLayout[], active:number) {
  const source = items[active].style.composition
  if (!source) return items
  const from = [source.primary,...source.additional]
  return items.map((item,i) => {
    const layout = item.style.composition
    if (i === active || !layout) return item
    const scale = layout.height/source.height
    function dress<T extends TextBox>(box:T, at:number):T {
      if (!from[at]) return box
      const { rotation:_rotation,...style } = typography(from[at])
      return { ...box,...style,...('text' in box ? { text:box.text,field:'field' in box ? box.field : undefined } : {}),
        size:style.size*scale,tracking:style.tracking*scale }
    }
    return { ...item,style:{ ...item.style,theme:items[active].style.theme,composition:{ ...layout,
      primary:dress(layout.primary,0),additional:layout.additional.map((b,j) => dress(b,j+1)) } } }
  })
}

// Размер надписи следует за словами, пока её высоту не задали вручную.
export function reshape(shape:SceneObject, patch:Partial<SceneObject>, width:number):SceneObject {
  const next = { ...shape,...patch }
  if ('height' in patch) next.sizing = undefined
  else if ('width' in patch && shape.sizing && !patch.sizing) next.sizing = 'wrap'
  const placed = Object.keys(patch).every(k => ['x','y','rotation','color','opacity','hidden'].includes(k))
  return placed ? next : fitText(next,next.caption,width)
}

// Новая плашка сразу ложится под текст, надпись — вниз кадра, чтобы не закрывать строки.
export function placed(kind:SceneObject['kind'], layout:SongLayout):SceneObject {
  const { width,height,primary,additional } = layout
  const next = decoration(kind,width,height)
  if (kind === 'caption') return reshape({ ...next,sizing:'auto',y:height*.9 },{ caption:next.caption },width)
  if (kind !== 'rect') return next
  const boxes = [primary,...additional].filter(b => !b.hidden)
  const pad = width*.02
  const x = Math.max(0,Math.min(...boxes.map(b => b.x))-pad), y = Math.max(0,Math.min(...boxes.map(b => b.y))-pad)
  return { ...next,x,y,color:'#0b1018',opacity:62,radius:3,
    width:Math.min(width,Math.max(...boxes.map(b => b.x+b.width))+pad)-x,height:Math.min(height,Math.max(...boxes.map(b => b.y+b.height))+pad)-y }
}
