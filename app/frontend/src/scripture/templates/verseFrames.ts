import type { ScriptureText, SongLayout, Surface, TextBox, VerseTemplate } from '../../protocol'
import { fitFields } from '../../display/verseLayout'
import { useLayoutEffect, useRef, useState } from 'react'
import { boxes } from '../../presentation/editor/songStyles'
import { withBoxes } from '../../presentation/editor/songStack'

type Ink = {width:number;height:number}

// Измеряем напечатанные строки прямо на холсте. У абзаца с балансировкой
// прямоугольник контейнера и края крайних букв могут сильно отличаться.
function measureLines(node:Element, scale:number):Ink {
  const range = document.createRange()
  const walker = document.createTreeWalker(node,NodeFilter.SHOW_TEXT)
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode)
    for (const rect of range.getClientRects()) {
      if (!rect.width) continue
      left = Math.min(left,rect.left)
      right = Math.max(right,rect.right)
      top = Math.min(top,rect.top)
      bottom = Math.max(bottom,rect.bottom)
    }
  }
  return {width:Math.ceil((right-left)*scale),height:Math.ceil((bottom-top)*scale)}
}

export function useVerseInk(template:VerseTemplate, verse:ScriptureText, fonts:number, enabled:boolean) {
  const canvas = useRef<HTMLDivElement>(null)
  const [ink, setInk] = useState<Ink[]>([])
  useLayoutEffect(() => {
    if (!enabled) return
    const frame = canvas.current!.querySelector('.song-canvas')!
    function read() {
      const width = frame.getBoundingClientRect().width
      if (!width) return
      const scale = template.composition!.width/width
      const next = Array.from(frame.querySelectorAll('.song-box'),node => measureLines(node,scale))
      setInk(old => old.length===next.length &&
        old.every((b,i) => b.width===next[i].width && b.height===next[i].height) ? old : next)
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(frame)
    return () => observer.disconnect()
  },[template,verse,fonts,enabled])
  return {canvas,ink}
}

// При растягивании короткой строки оставляем запас исходной области
// под длинные отрывки, не сдвигая надпись за неподвижный угол.
function reserve(start:number, length:number, available:number, anchor:number, limit:number) {
  const left = anchor ? Math.max(0,start)/anchor : Infinity
  const right = anchor<1 ? Math.max(0,limit-start-length)/(1-anchor) : Infinity
  const extra = Math.min(left,right,Math.max(0,available-length))
  return {start:start-extra*anchor,length:length+extra}
}

// Рамка выбора следует за надписью. Область для других стихов остаётся в шаблоне.
export function verseFrames(template: VerseTemplate, verse: ScriptureText, surface: Surface, tight: boolean, ink:Ink[]) {
  const layout = template.composition!
  const resolved = fitFields(template,verse,surface)
  const texts = [verse.text, ...resolved.additional.map(b => b.text)]
  const parallel = resolved.additional.length > layout.additional.length
  const frames = boxes(layout).map((box,i) => {
    const fit = i ? resolved.additional[i-1] : resolved.primary
    if (!tight || !texts[i] || box.rotation || (!i && parallel)) return {...box,size:fit.size}
    const measured = ink[i]
    if (!measured || measured.width<=0) return {...box,size:fit.size}
    const width = Math.min(box.width, Math.ceil(measured.width + fit.size*.24))
    const height = Math.min(box.height, Math.ceil(measured.height + fit.size*.09))
    return {...fit,width,height,
      x:box.x+(box.width-width)*({left:0,center:.5,right:1}[box.align]),
      y:box.y+(box.height-height)*({top:0,center:.5,bottom:1}[box.vertical])}
  })
  const handles = withBoxes(layout,frames)

  function restore(next: SongLayout) {
    const after = boxes(next)
    return withBoxes(layout,boxes(layout).map((box,i) => {
      const prev = frames[i], b = after[i]
      if (b.size !== prev.size) {
        const x = reserve(b.x,b.width,prev.width===box.width ? 0 : box.width,{left:0,center:.5,right:1}[box.align],layout.width)
        const y = reserve(b.y,b.height,prev.height===box.height ? 0 : box.height,{top:0,center:.5,bottom:1}[box.vertical],layout.height)
        return {...box,x:x.start,y:y.start,width:x.length,height:y.length,size:b.size,tracking:b.tracking}
      }
      if (prev.width !== b.width || prev.height !== b.height) {
        const horizontal = prev.width !== b.width || box.rotation
        const vertical = prev.height !== b.height || box.rotation
        return {...box,x:horizontal ? b.x : box.x,y:vertical ? b.y : box.y,
          width:horizontal ? b.width : box.width,height:vertical ? b.height : box.height,sizing:undefined}
      }
      if (prev.rotation !== b.rotation) return {...box,rotation:b.rotation}
      if (prev.x === b.x && prev.y === b.y) return box
      return {...box,x:box.x+(b.x-prev.x),y:box.y+(b.y-prev.y)}
    }))
  }
  return {texts,handles,restore}
}

export function styleFields(layout: SongLayout, indices: number[], patch: Partial<TextBox>) {
  return withBoxes(layout, boxes(layout).map((b,i) => indices.includes(i)
    ? {...b,...patch,...('height' in patch || 'width' in patch ? {sizing:undefined} : {})} : b))
}

// Сначала ищем свободную полосу сверху или снизу. Если вся высота занята,
// оставляем под новое поле место снизу, сохраняя пропорции расположения.
export function additionalField(layout: SongLayout, key: string) {
  const {width,height} = layout
  const h = Math.min(height*.12,84)
  const gap = height*.02
  const existing = boxes(layout).filter(b => !b.hidden).sort((a,b) => a.y-b.y)
  let y = gap
  for (const b of existing) {
    if (b.y >= y+h+gap) break
    y = Math.max(y,b.y+b.height+gap)
  }
  let base = layout
  if (y+h > height-gap) {
    y = height-h-gap
    const ratio = (y-gap)/height
    base = withBoxes(layout,boxes(layout).map(b => ({...b,y:b.y*ratio,height:b.height*ratio})))
  }
  const extra = {...layout.primary,x:width*.18,y,width:width*.64,height:h,
    size:44,align:'center' as const,vertical:'center' as const,rotation:0,
    sizing:'wrap' as const,hidden:false,pinned:false,runs:undefined,
    text:key==='адрес и перевод' ? '{{адрес}} · {{перевод}}' : '{{'+key+'}}'}
  return {...base,additional:[...base.additional,extra]}
}
