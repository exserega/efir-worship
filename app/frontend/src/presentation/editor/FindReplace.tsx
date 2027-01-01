import { uiText } from '../../i18n.ts'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { flushSync } from 'react-dom'
import { useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import type { Slide } from '../../protocol'
import { findAll, type Match } from './songText'

export interface FindHandle { open: () => void }

export function FindReplace({ handle, open, search, slides, saving, show, replace }: {
  handle: Ref<FindHandle>
  open: boolean
  search: (open: boolean) => void
  slides: Slide[]
  saving: boolean
  show: (match: Match) => void
  replace: (query: string, value: string) => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [value, setValue] = useState('')
  const [cursor, move] = useState(-1)
  const matches = useMemo(() => open ? findAll(slides, query) : [], [open, slides, query])
  useImperativeHandle(handle, () => ({
    open() {
      flushSync(() => search(true))
      field.current?.focus()
      field.current?.select()
    },
  }), [search])
  if (!open) return null
  const at = Math.min(cursor, matches.length - 1)
  function step(delta: number) {
    if (!matches.length) return
    const next = cursor < 0 ? (delta > 0 ? 0 : matches.length - 1) : (at + delta + matches.length) % matches.length
    move(next)
    show(matches[next])
  }
  return <div className="find-replace" role="search" onKeyDown={e => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    search(false)
  }}>
    <div>
      <input ref={field} autoFocus aria-label={uiText("Найти в песне")} placeholder={uiText("Найти")} value={query} maxLength={200}
        onChange={e => { setQuery(e.target.value); move(-1) }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1) } }}/>
      <output aria-label={uiText("Совпадений")}>{query ? (at >= 0 ? at + 1 + uiText(" из ") : '') + matches.length : ''}</output>
      <button type="button" className="icon-button" aria-label={uiText("Предыдущее совпадение")} disabled={!matches.length} onClick={() => step(-1)}><ChevronUp size={16}/></button>
      <button type="button" className="icon-button" aria-label={uiText("Следующее совпадение")} disabled={!matches.length} onClick={() => step(1)}><ChevronDown size={16}/></button>
    </div>
    <div>
      <input aria-label={uiText("Заменить на")} placeholder={uiText("Заменить на")} value={value} maxLength={200} onChange={e => setValue(e.target.value)}/>
      <button type="button" className="button" disabled={saving || !matches.length} onClick={() => { move(-1); replace(query, value) }}>{uiText("Заменить все")}</button>
    </div>
  </div>
}
