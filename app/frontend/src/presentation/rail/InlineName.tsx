import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { Check, X } from 'lucide-react'

export type Draft = {
  slot:string
  label:string
  initial?:string
  limit?:number
  color?:string
  save:(title:string,color?:string) => Promise<boolean>
}

const swatches = [
  ['#31546b',uiText("Синий")],['#385a42',uiText("Зелёный")],['#614c31',uiText("Охра")],['#5d4274',uiText("Фиолетовый")],
]

export function InlineName({draft,enabled,close,error}:{
  draft:Draft; enabled:boolean; close:()=>void; error:string
}) {
  const field = useRef<HTMLInputElement>(null)
  const [failed, fail] = useState(false)
  const [busy, wait] = useState(false)
  const [color, setColor] = useState(draft.color)
  useLayoutEffect(() => {
    const node = field.current!
    node.focus()
    node.select()
    node.scrollIntoView({block:'nearest'})
  },[draft])
  return <form className="rail-inline" onKeyDown={e => {
    e.stopPropagation()
    if (e.key === 'Escape' && !busy) { e.preventDefault(); close() }
  }} onSubmit={async e => {
    e.preventDefault()
    const title = field.current!.value.trim()
    if (!title || busy || !enabled) return
    wait(true)
    try {
      if (await draft.save(title,color)) close()
      else fail(true)
    } finally { wait(false) }
  }}>
    <input aria-label={draft.label} ref={field} maxLength={draft.limit ?? 100} required pattern=".*\S.*"
      placeholder={draft.label} readOnly={busy} defaultValue={draft.initial}/>
    <button type="submit" className="icon-button" disabled={!enabled || busy} aria-label={uiText("Сохранить название")}><Check size={16}/></button>
    <button type="button" className="icon-button" onClick={close} disabled={busy} aria-label={uiText("Отменить ввод")}><X size={16}/></button>
    {color && <div className="rail-colors" aria-label={uiText("Цвет раздела")}>
      {swatches.map(([hex,title]) => <button className="rail-swatch" type="button" key={hex}
        aria-label={title} title={title} style={{background:hex}} aria-pressed={color === hex}
        onClick={() => setColor(hex)}>{color === hex && <Check size={14}/>}</button>)}
    </div>}
    {failed && <small role="alert">{error || uiText("Не удалось сохранить. Повторите попытку.")}</small>}
  </form>
}
