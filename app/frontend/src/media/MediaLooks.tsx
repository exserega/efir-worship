import { closingQuote, uiText } from '../i18n.ts'
import { useState } from 'react'
import type { ClipEdit } from './ClipControls'
import { lookOptions, type Look } from './looks'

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
  const looks = lookOptions(mine)
  const current:Look = {brightness:o.brightness,contrast:o.contrast,saturation:o.saturation,
    blur:o.blur ?? 0,hue:o.hue ?? 0,invert:o.invert ?? false}
  const index = looks.findIndex(({look})=>Object.entries(current).every(([p,v])=>look[p as keyof Look]===v))
  const active = looks[index]
  function store(value:Record<string,Look>) {
    try {
      localStorage.setItem(key,JSON.stringify(value))
      update(value)
      report('')
      rename('')
    } catch { report(uiText("Не удалось сохранить настройки в профиле пульта.")) }
  }
  return <>
    <label>{uiText("Предустановка")}<select value={active ? index : ''} onChange={e=>set(looks[Number(e.target.value)].look)}>
      <option disabled value="">{uiText("Свои настройки")}</option>
      {looks.map(({name},i)=><option key={i} value={i}>{name}</option>)}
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
      <button type="button" className="button" disabled={!name.trim() || looks.some(item=>item.name===name.trim()) || !!active ||
        !validLook(current)}
        onClick={()=>store({...mine,[name.trim()]:current})}>{uiText("Добавить")}</button>
    </div>
    {active?.saved && <button type="button" className="button" onClick={()=>{
      const next = {...mine}
      delete next[active.name]
      store(next)
    }}>{uiText("Удалить предустановку «")}{active.name}{closingQuote}</button>}
    {error && <p role="alert">{error}</p>}
  </>
}
