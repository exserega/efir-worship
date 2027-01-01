import { uiText } from '../../i18n.ts'
import { RotateCw } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import type { TextBox } from '../../protocol'
import './frame-rotation.css'

export function localDelta(dx:number,dy:number,rotation=0) {
  const a = rotation*Math.PI/180
  return { dx:dx*Math.cos(a)+dy*Math.sin(a), dy:dy*Math.cos(a)-dx*Math.sin(a) }
}

// При изменении размера повернутой рамки противоположная ручка остаётся на месте.
export function anchorResize<T extends TextBox>(before:TextBox,next:T,edge:string):T {
  if (!before.rotation) return next
  const dx = (next.width-before.width)*(edge.includes('w') ? -.5 : edge.includes('e') ? .5 : 0)
  const dy = (next.height-before.height)*(edge.includes('n') ? -.5 : edge.includes('s') ? .5 : 0)
  const delta = localDelta(dx,dy,-before.rotation)
  return { ...next,x:before.x+(before.width-next.width)/2+delta.dx,y:before.y+(before.height-next.height)/2+delta.dy }
}

function angle(e:PointerEvent,x:number,y:number) {
  return Math.atan2(e.clientY-y,e.clientX-x)*180/Math.PI
}

export function FrameRotation({ box,change }:{box:TextBox;change:(rotation:number,id:string)=>void}) {
  const drag = useRef<{ x:number;y:number;offset:number;initial:number;id:string } | null>(null)
  const [active,set] = useState(false)
  const value = box.rotation ?? 0
  return <b className="frame-rotation" data-edge="rotation" title={uiText("Повернуть · Shift — шаг 15° · двойной щелчок — сброс")}
    onPointerDown={e => {
      e.stopPropagation()
      if (e.button!==0 || !e.isPrimary) return
      e.currentTarget.setPointerCapture(e.pointerId)
      const r = e.currentTarget.parentElement!.getBoundingClientRect()
      const x = r.left+r.width/2, y = r.top+r.height/2
      drag.current = { x,y,initial:value,offset:value-angle(e,x,y),id:crypto.randomUUID() }
      set(true)
    }}
    onPointerMove={e => {
      e.stopPropagation()
      const d = drag.current
      if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return
      const degrees = angle(e,d.x,d.y)+d.offset
      const step = e.shiftKey ? 15 : 1
      const n = Math.round(degrees/step)*step
      change((n+540)%360-180,d.id)
    }}
    onLostPointerCapture={() => { drag.current=null; set(false) }}
    onPointerCancel={() => { if (drag.current) change(drag.current.initial,drag.current.id) }}
    onDoubleClick={e => { e.stopPropagation(); change(0,crypto.randomUUID()) }}>
    <RotateCw size={15}/>
    {active && <output style={{rotate:-value+'deg'}}>{value}°</output>}
  </b>
}

// Вёрстка в cqw иногда добавляет строку на другом масштабе или после загрузки шрифта.
// Расширяем контур выбора по отрисованной копии, не записывая экранные пиксели в документ.
export function useFrameBounds(ref:RefObject<HTMLElement|null>,content:unknown) {
  useLayoutEffect(() => {
    const root = ref.current
    if (!root) return
    const observer = new ResizeObserver(measure)
    const frames = [...root.querySelectorAll<HTMLElement>('[data-frame]')].map(handle => {
      const node = root.querySelector<HTMLElement>('[data-copy="'+handle.dataset.frame+'"]')
      const copy = node?.querySelector<HTMLElement>(':scope > :is(.canvas-copy,.canvas-entry)')
      if (node) observer.observe(node)
      if (copy) observer.observe(copy)
      return { handle,node,copy }
    })
    function measure() {
      for (const { handle,node,copy } of frames) {
        const extra = node && copy && !node.dataset.play ? Math.max(0,copy.offsetHeight-node.offsetHeight) : 0
        const anchor = node?.style.justifyContent
        const top = anchor==='center' ? extra/2 : anchor==='flex-end' ? extra : 0
        handle.style.setProperty('--frame-top',top+'px')
        handle.style.setProperty('--frame-extra',extra+'px')
      }
    }
    measure()
    return () => observer.disconnect()
  },[ref,content])
}
