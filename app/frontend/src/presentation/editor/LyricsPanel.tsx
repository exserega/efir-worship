import { uiText } from '../../i18n.ts'
import { Link2, Plus, Replace, Search, X } from 'lucide-react'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type Ref } from 'react'
import type { Slide } from '../../protocol'
import { cleanText } from './cleanText'
import { sectionColors } from '../sectionColors'
import { FindReplace, type FindHandle } from './FindReplace'
import { SectionMenu } from './SectionMenu'
import { canMerge, songOf } from './songEdit'
import type { SlideOps } from './useSlideOps'
import type { Match } from './songText'

interface Props {
  slides: Slide[]
  selected: Slide
  material: Slide
  saving: boolean
  ops: SlideOps
  go: (slide: Slide) => void
  change: (text: string, block: number) => void
  replace: (query: string, value: string) => void
  insertSong: () => void
  close: () => void
  find: Ref<FindHandle>
}

type Caret = { id: string; block: number; at: number; end?: number }

export function LyricsPanel({ slides, selected, material, saving, ops, go, change, replace, insertSong, close, find }: Props) {
  const list = useRef<HTMLDivElement>(null)
  const caret = useRef<Caret>(undefined)
  const [searching, search] = useState(false)
  const song = useMemo(() => songOf(slides, selected), [slides, selected])
  const colors = useMemo(() => sectionColors(slides), [slides])
  const field = (id: string, block = 0) => list.current?.querySelector<HTMLTextAreaElement>(`[data-lyrics="${id}"][data-part="${block}"]`)

  function place({ id, block, at, end = at }: Caret) {
    const node = field(id, block)
    if (!node) return
    node.focus()
    node.setSelectionRange(at, end)
    node.scrollIntoView({ block: 'nearest' })
  }
  // Новое поле появляется после записи в историю. Каретку ставим, когда оно уже на экране.
  useLayoutEffect(() => {
    const target = caret.current
    if (!target || !field(target.id, target.block)) return
    caret.current = undefined
    place(target)
  })
  useEffect(() => {
    const node = field(selected.id)
    if (node && !list.current?.contains(document.activeElement)) node.scrollIntoView({ block: 'nearest' })
  }, [selected.id])

  function split(slide: Slide, offset: number) {
    const at = slides.indexOf(slide)
    const active = ops.split(at, offset, true)
    // Активным становится второй слайд. Он всегда идёт сразу за исходным.
    if (active) caret.current = { id: active, block: 0, at: 0 }
  }
  function merge(at: number) {
    const first = slides[at]
    if (!canMerge(first, slides[at + 1])) return false
    const length = first.text.length ? first.text.length + 1 : 0
    if (ops.merge(at)) caret.current = { id: first.id, block: 0, at: length }
    return true
  }

  function keyboard(e: KeyboardEvent<HTMLTextAreaElement>, slide: Slide, order: number, block: number) {
    if (e.nativeEvent.isComposing || saving) return
    const node = e.currentTarget
    const { selectionStart: from, selectionEnd: to, value } = node
    const line = value.lastIndexOf('\n', from - 1) + 1
    if (!block && e.key === 'Enter' && !e.shiftKey && from === to) {
      const blank = from > 0 && !value.slice(line, from).trim() && (from === value.length || value[from] === '\n')
      if (!e.ctrlKey && !e.metaKey && !blank) return
      e.preventDefault()
      e.stopPropagation()
      split(slide, from)
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || from !== to) return
    const at = slides.indexOf(slide)
    if (!block && e.key === 'Backspace' && from === 0 && order > 0) { if (merge(at - 1)) e.preventDefault() }
    else if (!block && e.key === 'Delete' && from === value.length && order < song.length - 1) { if (merge(at)) e.preventDefault() }
    else if (e.key === 'ArrowUp' && line === 0) jump(e, -1)
    else if (e.key === 'ArrowDown' && !value.includes('\n', from)) jump(e, 1)
  }
  function jump(e: KeyboardEvent<HTMLTextAreaElement>, step: number) {
    const fields = [...list.current!.querySelectorAll<HTMLTextAreaElement>('[data-lyrics]')]
    const next = fields[fields.indexOf(e.currentTarget) + step]
    if (!next) return
    e.preventDefault()
    const column = e.currentTarget.selectionStart - (e.currentTarget.value.lastIndexOf('\n', e.currentTarget.selectionStart - 1) + 1)
    const start = step < 0 ? next.value.lastIndexOf('\n') + 1 : 0
    const end = step < 0 ? next.value.length : (next.value + '\n').indexOf('\n')
    next.focus()
    next.setSelectionRange(Math.min(start + column, end), Math.min(start + column, end))
  }

  function show(match: Match) {
    const slide = slides.find(s => s.id === match.slide)
    if (!slide) return
    go(slide)
    requestAnimationFrame(() => place({ id: match.slide, block: match.block, at: match.start, end: match.end }))
  }

  return <section className="design-panel lyrics-panel" aria-label={uiText("Текст песни")}>
    <header className="studio-pane-heading"><h3>{uiText("Текст песни ")}<span>{song.length}</span></h3>
      <button type="button" className="icon-button" aria-label={uiText("Найти и заменить")} title={uiText("Найти и заменить (Ctrl+F)")} aria-pressed={searching}
        onClick={() => search(!searching)}>{searching ? <Replace size={17}/> : <Search size={17}/>}</button>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть панель")} onClick={close}><X size={17}/></button>
    </header>
    <FindReplace handle={find} open={searching} search={search} slides={song} saving={saving} show={show} replace={replace}/>
    <div className="lyrics-list" ref={list}>
      {song.map((slide, order) => {
        const at = slides.indexOf(slide)
        const current = slide === selected
        const view = current ? material : slide
        const starts = !order || song[order - 1].section !== slide.section
        const others = view.style?.composition?.additional ?? []
        return <Fragment key={slide.id}>
          {starts && <div className="lyrics-section" style={colors.get(slide.id) as CSSProperties}>
            <SectionMenu slides={slides} at={at} whole disabled={saving} choose={ops.section}/></div>}
          <div className="lyrics-slide" data-current={current}>
            <button type="button" className="lyrics-number" tabIndex={-1} title={uiText("Слайд ") + (at + 1)} disabled={saving}
              onClick={() => { go(slide); requestAnimationFrame(() => field(slide.id)?.focus()) }}>{at + 1}
              {slide.reprise && <Link2 size={12} aria-label={uiText("Связанный повтор")}/>}</button>
            <div>
              <textarea rows={1} data-lyrics={slide.id} data-part={0} aria-label={uiText("Слова слайда ") + (at + 1)} disabled={saving} maxLength={1600}
                value={view.text} placeholder={uiText("Пустой слайд")} onFocus={() => go(slide)} onChange={e => change(e.target.value, 0)}
                onPaste={e => {
                  const text = cleanText(e.clipboardData.getData('text/plain')).trim()
                  if (!/\n[ \t]*\n/.test(text)) return
                  e.preventDefault()
                  const { selectionStart: from, selectionEnd: to, value } = e.currentTarget
                  ops.paste(at, value.slice(0, from) + text + value.slice(to))
                }}
                onKeyDown={e => keyboard(e, slide, order, 0)}/>
              {others.map((box, i) => !box.field && <textarea key={i} rows={1} className="lyrics-second" data-lyrics={slide.id} data-part={i + 1}
                aria-label={uiText("Слайд ") + (at + 1) + uiText(", текст ") + (i + 2)} disabled={saving} maxLength={1600} value={box.text}
                placeholder={uiText("Второй текст")} onFocus={() => go(slide)} onChange={e => change(e.target.value, i + 1)}
                onKeyDown={e => keyboard(e, slide, order, i + 1)}/>)}
            </div>
          </div>
        </Fragment>
      })}
      <button type="button" className="button lyrics-add" disabled={saving || slides.length >= 300} onClick={() => {
        const id = ops.insert(slides.indexOf(song[song.length - 1]))
        if (id) caret.current = { id, block: 0, at: 0 }
      }}><Plus size={15}/>{uiText("Слайд в конец")}</button>
      <button type="button" className="button lyrics-add" disabled={saving} onClick={insertSong}>{uiText("Вставить другую песню…")}</button>
    </div>
    <small className="lyrics-hint">{uiText("Пустая строка начинает новый слайд. Backspace в начале соединяет со слайдом выше.")}</small>
  </section>
}
