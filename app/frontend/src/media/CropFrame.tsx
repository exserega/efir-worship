import { uiText } from '../i18n.ts'
import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import './crop-frame.css'

const handles = {
  nw:uiText("Верхний левый угол"), n:uiText("Верх"), ne:uiText("Верхний правый угол"), e:uiText("Справа"),
  se:uiText("Нижний правый угол"), s:uiText("Низ"), sw:uiText("Нижний левый угол"), w:uiText("Слева"),
}
type Handle = keyof typeof handles | 'move'
type Drag = {id:number; handle:Handle; x:number; y:number; start:number[]}
const clamp = (v:number, min:number, max:number) => Math.min(max, Math.max(min, v))

// Отступы в процентах от исходника до масштабирования и поворота.
function adjust([t,r,b,l]:number[], handle:Handle, x:number, y:number) {
  if (handle==='move') {
    x = clamp(x,-l,r)
    y = clamp(y,-t,b)
    l+=x; r-=x; t+=y; b-=y
  } else {
    if (handle.includes('w')) l=clamp(l+x,0,Math.max(0,98-r))
    if (handle.includes('e')) r=clamp(r-x,0,Math.max(0,98-l))
    if (handle.includes('n')) t=clamp(t+y,0,Math.max(0,98-b))
    if (handle.includes('s')) b=clamp(b-y,0,Math.max(0,98-t))
  }
  return [t,r,b,l].map(v=>Math.round(v*1000)/1000)
}

export function CropFrame({crop, change, ratio}:{
  crop:number[]; change:(crop:number[])=>void; ratio:number
}) {
  const drag = useRef<Drag | null>(null)
  function begin(event:PointerEvent<HTMLButtonElement>,handle:Handle) {
    if (event.button!==0 || drag.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {id:event.pointerId,handle,x:event.clientX,y:event.clientY,start:crop}
  }
  function move(e:PointerEvent<HTMLDivElement>) {
    const d = drag.current
    if (!d || d.id!==e.pointerId) return
    const rect=e.currentTarget.getBoundingClientRect()
    change(adjust(d.start,d.handle,100*(e.clientX-d.x)/rect.width,100*(e.clientY-d.y)/rect.height))
  }
  function key(e:KeyboardEvent, handle:Handle) {
    const step=e.shiftKey ? 1 : .1
    const dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0
    const dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0
    if (!dx && !dy) return
    e.preventDefault()
    change(adjust(crop,handle,dx,dy))
  }
  function control(handle:Handle, name:string) {
    return <button key={handle} type="button" data-edge={handle} aria-label={name} title={name}
      onPointerDown={e=>begin(e,handle)} onKeyDown={e=>key(e,handle)}/>
  }
  return <div className="crop-source" style={{aspectRatio:ratio,width:'min(100cqw, '+100*ratio+'cqh)'}}
    onPointerMove={move} onLostPointerCapture={()=>{drag.current=null}}
    onPointerCancel={()=>{if (drag.current) change(drag.current.start)}}>
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"
      style={{position:'absolute',inset:0,width:'100%',height:'100%'}}>
      <path fill="black" fillOpacity=".64" fillRule="evenodd"
        d={`M0 0H100V100H0Z M${crop[3]} ${crop[0]}H${100-crop[1]}V${100-crop[2]}H${crop[3]}Z`}/>
    </svg>
    <div className="crop-window" style={{inset:crop.map(v=>v+'%').join(' ')}}>
      {control('move',uiText("Переместить область"))}
      {(Object.keys(handles) as (keyof typeof handles)[]).map(h=>control(h,handles[h]))}
    </div>
  </div>
}
