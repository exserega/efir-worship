import { uiText } from '../i18n.ts'
import { useRef, useState, type PointerEvent } from 'react'
import { Flag, RotateCcw, X } from 'lucide-react'
import type { Marker, Options } from './options'
import { timecode } from './FileInfo'

export type ClipEdit = { options:Options; set:(patch:Partial<Options>)=>void }
type Bounds = ClipEdit & { read:()=>number }
type Timeline = Bounds & { seek:(time:number)=>void; fps?:number }
const colors = {blue:uiText("Голубой"), gold:uiText("Жёлтый"), green:uiText("Зелёный"), red:uiText("Красный")}
const ms = (t:number)=> Math.round(t*1000)/1000

function TimeField({value,label,commit}:{value:number;label:string;commit:(at:number)=>void}) {
  const [text,edit] = useState<string>()
  function finish() {
    if (text===undefined) return
    const parts=text.trim().replace(',','.').split(':')
    const ok=parts.length<=3 && parts.every((part,i)=>i===parts.length-1 ?
      /^\d+(\.\d{1,3})?$/.test(part) && (!i || Number(part)<60) :
      /^\d+$/.test(part) && (!i || Number(part)<60))
    commit(ok ? parts.reduce((t,v)=>60*t+Number(v),0) : NaN)
    edit(undefined)
  }
  return <input aria-label={label} title={uiText("Минуты и секунды или время в секундах")} type="text"
    value={text ?? timecode(ms(value))} onFocus={e=>e.currentTarget.select()}
    onChange={e=>edit(e.target.value)} onBlur={finish} onKeyDown={e=>{
      if (e.key==='Enter') { e.preventDefault(); e.currentTarget.blur() }
      if (e.key==='Escape' && text!==undefined) { e.preventDefault(); e.stopPropagation(); edit(undefined) }
    }}/>
}

export function ClipBounds({options:o,set,read}:Bounds) {
  const [note,report]=useState('')
  const end=o.stop || o.duration
  function mark(start:boolean, seconds:number) {
    const at=ms(seconds)
    if (!Number.isFinite(at) || at<0 || at>ms(o.duration)) {
      report(uiText("Укажите время в пределах записи."))
      return
    }
    if (start ? at>=end : at<=o.start) {
      report(start?uiText("Выберите позицию до выхода."):uiText("Выберите позицию после входа."))
      return
    }
    report('')
    set(start?{start:at}:{stop:at>=ms(o.duration)?0:at})
  }
  return <div className="clip-bounds">
    {[true,false].map(start=>{
      const label=start?uiText("Точка входа"):uiText("Точка выхода")
      return <div key={label}>
        <span>{label}</span>
        <TimeField label={label} value={start?o.start:end} commit={at=>mark(start,at)}/>
        <button type="button" disabled={!o.duration} onClick={()=>mark(start,read())}
          aria-label={start?uiText("Задать точку входа"):uiText("Задать точку выхода")}
          title={label+uiText(" по текущей позиции плеера")}>{uiText("Из плеера")}</button>
      </div>
    })}
    <div className="clip-duration">
      <span>{uiText("Длительность")}</span>
      <span title={uiText("С учётом скорости")}>{timecode(ms((end-o.start)/(o.rate || 1)))}</span>
      <button type="button" title={uiText("Сбросить границы")} aria-label={uiText("Сбросить границы")} disabled={!o.start && !o.stop}
        onClick={()=>{set({start:0,stop:0});report('')}}><RotateCcw size={14}/></button>
    </div>
    {note && <p role="alert">{note}</p>}
  </div>
}

export function ClipControls({options:o,set,read,seek,fps}:Timeline) {
  const [note,report]=useState('')
  const end=o.stop || o.duration
  const markers=o.markers ?? []
  const track=useRef<HTMLDivElement>(null)
  function add() {
    const at=Math.min(o.duration,ms(read()))
    if (markers.some(m=>m.at===at)) {report(uiText("Здесь уже есть метка."));return}
    const color=(Object.keys(colors) as Marker['color'][])[markers.length%4]
    set({markers:[...markers,{at,color,label:''}].sort((a,b)=>a.at-b.at)})
    report('')
  }
  function adjust(start:boolean,seconds:number) {
    const at=start?Math.max(0,Math.min(end-.001,ms(seconds))):Math.min(o.duration,Math.max(o.start+.001,ms(seconds)))
    set(start?{start:at}:{stop:at>=o.duration?0:at})
    seek(at)
  }
  function handle(start:boolean) {
    const value=start?o.start:end
    function drag(e:PointerEvent<HTMLButtonElement>) {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      const box=track.current!.getBoundingClientRect()
      adjust(start, (e.clientX-box.left)*o.duration/box.width)
    }
    const name=start?uiText("Начало фрагмента"):uiText("Конец фрагмента")
    return <button type="button" className="clip-handle" data-start={start} role="slider" aria-label={name}
      aria-valuemin={start?0:o.start} aria-valuemax={start?end:o.duration} aria-valuenow={value}
      title={name+' · '+timecode(value)} style={{left:value/o.duration*100+'%'}}
      onPointerDown={e=>{if (e.button===0) {e.currentTarget.setPointerCapture(e.pointerId);seek(value)}}}
      onPointerMove={drag} onKeyDown={e=>{
        if (e.key==='ArrowLeft'||e.key==='ArrowRight') {
          e.preventDefault()
          adjust(start,value+(e.key==='ArrowLeft'?-1:1)*(e.shiftKey?1:fps?1/fps:.1))
        }
      }}/>
  }
  return <div className="clip-controls">
    <div className="clip-buttons">
      <span>{note || uiText("Фрагмент · ")+timecode(ms(o.start))+' – '+timecode(ms(end))}</span>
      <button type="button" disabled={!o.duration || markers.length>=100} title={uiText("Добавить метку на текущей позиции")}
        aria-label={uiText("Добавить метку")} onClick={add}><Flag size={14}/>{uiText("Метка")}</button>
    </div>
    {!!o.duration && <div className="clip-segment" ref={track}>
      <i style={{left:o.start/o.duration*100+'%',right:100-end/o.duration*100+'%'}}/>
      {handle(true)}{handle(false)}
      {markers.map(m=><button type="button" key={m.at} data-color={m.color}
        title={m.label || timecode(m.at,fps)} aria-label={uiText("К метке ")+timecode(m.at,fps)}
        style={{left:m.at/o.duration*100+'%'}} onClick={()=>seek(m.at)}/>)}
    </div>}
  </div>
}

export function MarkerList({options, set, seek}:ClipEdit & {seek:(at:number)=>void}) {
  const markers = options.markers ?? []
  return <div className="clip-markers">
    <strong>{uiText("Метки · ")}{markers.length}</strong>
    {!markers.length && <p>{uiText("Выберите позицию на шкале и нажмите «Метка».")}</p>}
    {markers.map((m,i) => {
      const update = (patch:Partial<Marker>) => set({markers:markers.map(v=>v===m?{...v,...patch}:v)})
      return <div key={m.at}>
        <select aria-label={uiText("Цвет метки ") + (i+1)} data-color={m.color} value={m.color}
          onChange={e=>update({color:e.target.value as Marker['color']})}>
          {Object.entries(colors).map(([k,name])=><option key={k} value={k}>{name}</option>)}
        </select>
        <button type="button" onClick={()=>seek(m.at)}>{timecode(m.at)}</button>
        <input aria-label={uiText("Название метки ") + (i+1)} value={m.label} placeholder={uiText("Название")} maxLength={60}
          onChange={e=>update({label:e.target.value})}/>
        <button type="button" aria-label={uiText("Удалить метку ") + (i+1)} onClick={()=>set({markers:markers.filter(v=>v!==m)})}><X size={14}/></button>
      </div>
    })}
  </div>
}
