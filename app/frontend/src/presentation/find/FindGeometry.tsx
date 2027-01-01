import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Maximize2, Minimize2 } from 'lucide-react'
import { PaneDivider } from '../PaneDivider'

const key = 'efir.find.layout.v1'
const initial = { width:1000, height:650, ratio:0.52, maximized:false }
const minimum = { width:720, height:400 }
const gap = 10
const sides = ['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se']
type Layout = typeof initial
type Point = { left:number; top:number }
type Frame = Point & typeof minimum
type Drag = { id:number; x:number; y:number; edge:string; frame:Frame }

function read():Layout {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (saved && Number.isFinite(saved.width) && saved.width >= minimum.width &&
        Number.isFinite(saved.height) && saved.height >= minimum.height &&
        Number.isFinite(saved.ratio) && saved.ratio > 0 && saved.ratio < 1)
      return { width:saved.width, height:saved.height, ratio:saved.ratio, maximized:saved.maximized === true }
  } catch { /* Используем исходные размеры. */ }
  return initial
}

function viewport() {
  return { width:window.innerWidth - gap * 2, height:window.innerHeight - gap * 2 }
}

function clamp(value:number, min:number, max:number) {
  return Math.max(min, Math.min(max, Math.round(value)))
}

export function useFindGeometry(split:boolean) {
  const [layout,setLayout] = useState(read)
  const [bounds,setBounds] = useState(viewport)
  const [position,place] = useState<Point>()
  const [draft,preview] = useState<Frame>()
  const drag = useRef<Drag | null>(null)
  const { maximized } = layout
  const narrow = bounds.width < minimum.width

  useLayoutEffect(() => {
    const fit = () => {
      drag.current = null
      preview(undefined)
      place(undefined)
      setBounds(viewport())
    }
    window.addEventListener('resize',fit)
    return () => window.removeEventListener('resize',fit)
  },[])

  function update(changes:Partial<Layout>, done = true) {
    const next = { ...layout, ...changes }
    setLayout(next)
    if (done) {
      try { localStorage.setItem(key,JSON.stringify(next)) } catch { /* До закрытия окна. */ }
    }
  }

  const width = maximized ? bounds.width : Math.min(layout.width,bounds.width)
  const height = maximized || narrow ? bounds.height : Math.min(layout.height,bounds.height)
  const frame = draft ?? {
    width, height,
    left:!maximized && position ? position.left : gap + Math.floor((bounds.width-width)/2),
    top:!maximized && position ? position.top : gap + Math.floor((bounds.height-height)/2),
  }
  const available = frame.width - 3 // Два края окна и линия разделителя
  const normal = Math.round(initial.ratio * available)
  const first = clamp(layout.ratio * available,250,available-280)

  function start(e:PointerEvent,edge:string) {
    if (e.button !== 0 || drag.current) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { id:e.pointerId, x:e.clientX, y:e.clientY, edge, frame }
  }
  function move(e:PointerEvent, done = false) {
    const origin = drag.current
    if (!origin || origin.id !== e.pointerId) return
    const {edge, frame:f} = origin
    const right = f.left + f.width
    const bottom = f.top + f.height
    const next = { ...f }
    if (edge.includes('w')) {
      next.left = clamp(f.left + e.clientX-origin.x, gap, right-minimum.width)
      next.width = right-next.left
    } else if (edge.includes('e')) {
      next.width = clamp(f.width + e.clientX-origin.x, minimum.width, bounds.width+gap-f.left)
    }
    if (edge.includes('n')) {
      next.top = clamp(f.top + e.clientY-origin.y, gap, bottom-minimum.height)
      next.height = bottom-next.top
    } else if (edge.includes('s')) {
      next.height = clamp(f.height + e.clientY-origin.y, minimum.height, bounds.height+gap-f.top)
    }
    if (!done) return preview(next)
    drag.current = null
    preview(undefined)
    place(next)
    update({
      width:next.width === f.width ? layout.width : next.width,
      height:next.height === f.height ? layout.height : next.height,
    })
  }
  function cancel() {
    if (!drag.current) return false
    drag.current = null
    preview(undefined)
    return true
  }
  function sizeWithKeys(e:KeyboardEvent) {
    if (maximized || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(e.key)) return
    e.preventDefault()
    place(undefined)
    const step = e.shiftKey ? 48 : 12
    if (e.key === 'Home') update(initial)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight')
      update({ width:clamp(width + (e.key === 'ArrowLeft' ? -step : step),minimum.width,bounds.width) })
    else update({ height:clamp(height + (e.key === 'ArrowUp' ? -step : step),minimum.height,bounds.height) })
  }

  const label = maximized ? uiText("Восстановить размер поиска") : uiText("Развернуть поиск")
  const divided = split && !narrow
  return {
    frame, narrow, cancel,
    toggle:!narrow && <button type="button" className="find-maximize" aria-label={label}
      title={maximized ? label : label + uiText(" · Стрелки меняют размер, Home возвращает исходный")}
      onKeyDown={sizeWithKeys} onClick={() => update({ maximized:!maximized })}>
      {maximized ? <Minimize2 size={16}/> : <Maximize2 size={16}/>}
    </button>,
    columns:divided ? first + 'px 1px minmax(0,1fr)' : 'minmax(0,1fr)',
    divider:divided && <PaneDivider pane="find" label={uiText("Ширина списка результатов")} controls="find-results"
      value={first} min={250} max={available-280} defaultValue={normal}
      onResize={(size,done) => update({ ratio:size === normal ? initial.ratio : size/available },done)}/>,
    edges:!maximized && !narrow && bounds.height >= minimum.height && sides.map(edge =>
      <div key={edge} aria-hidden className="find-edge" data-edge={edge} style={{cursor:edge+'-resize'}}
        onPointerDown={e => start(e,edge)} onPointerMove={e => move(e)} onPointerUp={e => move(e,true)}
        onLostPointerCapture={cancel} onPointerCancel={cancel}/>),
  }
}
