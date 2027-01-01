import { uiText } from '../i18n.ts'
import { useState } from 'react'
import type { ClipEdit } from './ClipControls'
import type { Options } from './options'

type Look = Pick<Options,'brightness'|'contrast'|'saturation'|'blur'|'hue'|'invert'>
const neutral:Look = {brightness:100, contrast:100, saturation:100, blur:0, hue:0, invert:false}
const builtins:Record<string,Look> = {
  'Без коррекции':neutral,
  'Тёмный фон': {...neutral,brightness:52,saturation:78},
  'Чёрно-белый': {...neutral,saturation:0,contrast:112},
  'Мягкий фон': {...neutral,brightness:75,blur:6},
  'Насыщенный': {...neutral,saturation:128,contrast:110},
  'Негатив': {...neutral,invert:true},
}
export function validLook(value:Look) {
  return [value.brightness,value.contrast,value.saturation].every(v=>Number.isInteger(v) && v>=0 && v<=200)
    && (value.blur ?? 0)>=0 && (value.blur ?? 0)<=30
    && Number.isInteger(value.hue ?? 0) && Math.abs(value.hue ?? 0)<=180
}
const key = 'efir-media-looks'
function read():Record<string,Look> {
  try { return JSON.parse(localStorage.getItem(key) || '{}') ?? {} } catch { return {} }
}

export function MediaLooks({options:o,set}:ClipEdit) {
  const [mine, update] = useState(read)
  const [name, rename] = useState('')
  const [error, report] = useState('')
  const looks = {...builtins,...mine}
  const current:Look = {brightness:o.brightness,contrast:o.contrast,saturation:o.saturation,
    blur:o.blur ?? 0,hue:o.hue ?? 0,invert:o.invert ?? false}
  const active = Object.keys(looks).find(k=>Object.entries(current).every(([p,v])=>looks[k][p as keyof Look]===v))
  function store(value:Record<string,Look>) {
    try {
      localStorage.setItem(key,JSON.stringify(value))
      update(value)
      report('')
      rename('')
    } catch { report(uiText("Не удалось сохранить настройки в профиле пульта.")) }
  }
  return <>
    <label>{uiText("Предустановка")}<select value={active ?? ''} onChange={e=>set(looks[e.target.value])}>
      <option disabled value="">{uiText("Свои настройки")}</option>
      {Object.keys(looks).map(k=><option key={k}>{k}</option>)}
    </select></label>
    {Object.entries({brightness:uiText("Яркость, %"),contrast:uiText("Контраст, %"),saturation:uiText("Насыщенность, %"),blur:uiText("Размытие, пкс"),hue:uiText("Оттенок, °")}).map(([k,label])=>{
      const value = current[k as Exclude<keyof Look,'invert'>] ?? 0
      const min = k==='hue' ? -180 : 0
      const max = k==='hue' ? 180 : k==='blur' ? 30 : 200
      return <label key={k}><span>{label}</span><span className="look-value">
        <input type="range" aria-label={label+uiText(" · ползунок")} min={min} max={max} value={Number.isNaN(value)?0:value} onChange={e=>set({[k]:e.target.valueAsNumber})}/>
        <input type="number" aria-label={label} min={min} max={max} required value={Number.isNaN(value)?'':value} onChange={e=>set({[k]:e.target.valueAsNumber})}/>
      </span></label>
    })}
    <label>{uiText("Инверсия")}<input type="checkbox" checked={!!o.invert} onChange={e=>set({invert:e.target.checked})}/></label>
    <div className="save-look">
      <input placeholder={uiText("Название предустановки")} maxLength={48} value={name} onChange={e=>rename(e.target.value)}/>
      <button type="button" className="button" disabled={!name.trim() || name.trim() in looks || !!active ||
        !validLook(current)}
        onClick={()=>store({...mine,[name.trim()]:current})}>{uiText("Добавить")}</button>
    </div>
    {active && Object.hasOwn(mine,active) && <button type="button" className="button" onClick={()=>{
      const next = {...mine}
      delete next[active]
      store(next)
    }}>{uiText("Удалить предустановку «")}{active}»</button>}
    {error && <p role="alert">{error}</p>}
  </>
}
