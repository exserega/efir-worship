import { uiText } from '../i18n.ts'
import { X } from 'lucide-react'
import { useState, type Ref } from 'react'
import type { Command, Verse } from '../protocol'
import type { ReferenceItem } from '../transport/bible'

export type VersePlan = {
  id:string
  translation:string
  parallel:string
  enabled:boolean
  command:(payload:Command) => Promise<boolean>
  inform:(message:string) => void
  error:string
}

export type Preview = {
  items:ReferenceItem[]
  translation:string
  parallel?:string
  plan_id:string
  signal:AbortSignal
}

export function looksLikeList(text:string) {
  if (!/\d+\D+\d/.test(text)) return false
  if (/[;\r\n]|\s(?:и|and)\s/iu.test(text)) return true
  const afterWord = text.slice(text.search(/\p{L}/u) + 1)
  return /\d[\s,]+(?:[1-4](?:-е)?\s*)?\p{L}+\.?\s*\d/iu.test(afterWord)
    || /\d\s*[:.,]\s*\d+(?:\s*[-–—]\s*\d+)?\s*,\s*\d/.test(text)
}

type Props = {
  plan:VersePlan
  preview:Preview
  addButton:Ref<HTMLButtonElement>
  choose:(verse:Verse) => void
  finish:() => void
  focus:() => void
}

export function VerseList({plan,preview,addButton,choose,finish,focus}:Props) {
  const {translation,parallel,plan_id,signal} = preview
  const [items, setItems] = useState(preview.items)
  const [saving, save] = useState(false)
  const [failed, fail] = useState(false)
  const passages = items.flatMap(item => {
    if (item.problem !== null) return []
    const {book,chapter,first,last} = item
    return [{book,chapter,first,last,title:item.reference.slice(0,100)}]
  })
  const missing = items.length - passages.length
  const changed = plan.id !== plan_id

  async function add() {
    save(true)
    fail(false)
    const done = await plan.command({action:'library',operation:{
      kind:'create_passages',plan_id,translation,parallel,passages,
    }})
    save(false)
    if (done) {
      plan.inform(uiText("Добавлено в план: ") + passages.length)
      if (!signal.aborted) finish()
    } else fail(true)
  }

  function remove(item:ReferenceItem) {
    if (items.length === 1) finish()
    else {
      setItems(items.filter(row => row !== item))
      focus()
    }
  }

  return <div className="verse-list">
    <div className="verse-list-items">
      {items.map(item => <div key={item.reference + item.source} className="verse-list-row">
        <button type="button" className="verse-list-place" disabled={saving || !!item.problem}
          title={item.source} onClick={() => choose({translation,parallel_translation:parallel,
            reference:item.reference,text:item.text})}>
          <strong>{item.reference}</strong>
          <span>{item.problem || item.text}</span>
        </button>
        <button type="button" disabled={saving} title={uiText("Убрать из списка")} aria-label={uiText("Убрать из списка")}
          onClick={() => remove(item)}><X size={16}/></button>
      </div>)}
    </div>
    {changed && <p role="alert">{uiText("Сменился план. Повторите поиск.")}</p>}
    {failed && <p role="alert">{plan.error || uiText("Не удалось добавить. Проверьте связь и повторите.")}</p>}
    <div className="verse-list-actions">
      <button type="button" className="button primary" ref={addButton} onClick={add}
        disabled={changed || !plan.enabled || saving || !passages.length}>
        {saving ? uiText("Добавляю…") : uiText("Добавить в план · ") + passages.length}
      </button>
      {missing > 0 && <span role="status">{uiText("Не найдено: ")}{missing}</span>}
    </div>
  </div>
}
