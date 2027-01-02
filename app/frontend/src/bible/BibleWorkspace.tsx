import { uiText } from '../i18n.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, History, X, ZoomIn, ZoomOut, ArrowRight, EyeOff } from 'lucide-react'
import type { Command, State, Verse } from '../protocol'
import { AudienceTheme } from '../scripture/templates/VerseThemes'
import { VerseDesigner } from '../scripture/templates/VerseDesigner'
import { Bible } from './Bible'
import { BookPicker } from './BookPicker'
import { combine, locate, programVerses, type Place } from './passage'
import { materialDestinations } from '../display/frame'
import { useCompactNames } from '../screens/OutputNames'
import { useManualFields } from './BibleSession'
import { remember } from './edition'
import { useChapter } from './useChapter'
import { makeTiles, VerseTiles } from './VerseTiles'
import './workspace.css'

interface Props {
  state:State; enabled:boolean; connected:boolean; error:string; request?:{verse?:Verse; query?:string}
  command:(payload:Command)=>Promise<boolean>; show:(verse:Verse)=>Promise<boolean>
  prepare:(verse:Verse)=>void; hide:()=>Promise<boolean>; close:()=>void
}

const historyKey = 'efir.bible.recent'
function recent():Place[] {
  try { return JSON.parse(sessionStorage.getItem(historyKey) || '[]') } catch { return [] }
}

export function BibleWorkspace({state,enabled,connected,error,request,prepare,show,hide,close,command}:Props) {
  const fields = useManualFields()
  const c = useChapter(fields.translation,connected)
  const {translation,parallel,book,number,rows,chapters} = c
  const parallelField = useRef<HTMLSelectElement>(null)
  const [reading, read] = useState(false)
  const [available, measure] = useState(0)
  const [zoom, resize] = useState(() => {
    const stored = Number(localStorage.getItem('efir.bible.zoom'))
    return stored>=160 && stored<=800 ? stored : 420
  })
  function scale(width:number) {
    const value = Math.max(160,Math.min(800,width))
    resize(value)
    localStorage.setItem('efir.bible.zoom',String(value))
  }
  // Шаг кнопки меняет число колонок даже на очень широком мониторе.
  const gap = 7
  const columns = Math.max(1,Math.floor((available+gap)/(zoom+gap)))
  const smaller = Math.floor((available+gap)/(columns+1))-gap
  const larger = Math.floor((available+gap)/columns)-gap+1
  const [anchor, start] = useState(0)
  const [cursor, point] = useState<{number:number; part:number}>()
  const [pending, seek] = useState<{first:number;last:number;follow?:boolean;show?:boolean;origin?:{book:string;chapter:number}}>()
  const [notice, inform] = useState('')
  const [history, update] = useState(recent)
  const [expanded, expand] = useState(false)
  const [merge, group] = useState(false)
  const tiles = useMemo(() => makeTiles(rows,state.verse_templates),[rows,state.verse_templates])
  const index = tiles.findIndex(t => t.number === cursor?.number && t.part === Math.min(cursor.part,t.total-1))
  function select(i:number) {
    point(tiles[i] ? {number:tiles[i].number,part:tiles[i].part} : undefined)
  }
  const tile = tiles[index]
  const first = Math.min(anchor,tile?.number ?? 0)
  const last = Math.max(anchor,tile?.number ?? 0)
  const range = first !== last
  const missing = rows.some(v => v.number >= first && v.number <= last && parallel && !v.parallel_text)
  const selected = range ? combine(rows,first,last) : tile?.verse
  const tooLong = !!selected && Math.max(selected.text.length,selected.parallel_text?.length ?? 0)>1600
  const ready = !c.loading && !missing && selected && !tooLong ? selected : undefined
  const program = state.program.overlay ?? state.program.base
  const position = chapters.indexOf(number)
  const names = useCompactNames()
  const routes = connected && program ? materialDestinations(state,names,program) : []
  const onAir = useMemo(() => programVerses(rows,program),[rows,program])
  const live = useMemo(() => new Set(tiles.flatMap((t,i) => onAir && t.number >= onAir.first && t.number <= onAir.last &&
    (onAir.first !== onAir.last || t.verse.text === program?.text && (t.verse.parallel_text ?? '') === (program.parallel_text ?? ''))
    ? [i] : [])),[tiles,onAir,program])
  const single = onAir?.first === onAir?.last
  const selectionLive = !!onAir && (range ? onAir.first === first && onAir.last === last : single && live.has(index))

  useEffect(() => {
    if (program?.kind !== 'scripture' || !program.translation) return
    const entry = {reference:program.reference.split(' · ')[0],translation:program.translation,
      parallel_translation:program.parallel_translation}
    const next = [entry,...recent().filter(v => v.reference !== entry.reference || v.translation !== entry.translation)].slice(0,12)
    sessionStorage.setItem(historyKey,JSON.stringify(next))
    update(next)
  }, [program?.reference,program?.translation,program?.parallel_translation])

  function open(place:Place) {
    expand(false)
    inform('')
    select(-1)
    const target = c.open(place)
    if (target) seek(target)
    else inform(uiText("Не удалось открыть главу. Выберите книгу вручную."))
  }
  useEffect(() => {
    if (request?.verse) open(request.verse)
    else seek(undefined)
  },[request])
  useEffect(() => {
    if (!pending || c.loading || !tiles.length) return
    if (pending.origin && (pending.origin.book !== book || pending.origin.chapter !== number)) {
      seek(undefined)
      return
    }
    const i = tiles.findIndex(t => t.number === pending.last)
    if (i < 0) inform(uiText("Этого стиха нет в главе."))
    else if (pending.follow) { start(pending.first); select(i) }
    else {
      const value = pick(i,false,pending.first)
      if (pending.show && value) void show(value)
    }
    seek(undefined)
  },[pending,c.loading,tiles,book,number])

  // «Дальше» и «Назад» справа меняют программу. Если выбран показанный стих, центр идёт за ней.
  const followed = useRef<string>(undefined)
  const cursorOnAir = useRef(false)
  useEffect(() => {
    const current = program?.kind === 'scripture' ? [program.reference,program.translation,program.text].join('|') : ''
    const changed = followed.current !== undefined && followed.current !== current
    followed.current = current
    if (changed && current && cursorOnAir.current && !selectionLive && program?.translation === translation &&
      (program.parallel_translation ?? '') === parallel) {
      const place = locate({reference:program.reference,translation})
      if (place) {
        const i = [...live].at(-1)
        if (i !== undefined) { start(place.first); select(i) }
        else if (place.book !== book || place.chapter !== number) {
          navigate(place.book,place.chapter)
          seek({first:place.first,last:place.last,follow:true})
        }
      }
      return
    }
    cursorOnAir.current = selectionLive
  }, [program,selectionLive])

  // При возврате в Библию сразу виден стих, который сейчас показан.
  const opened = useRef(false)
  useEffect(() => {
    if (opened.current || c.loading || !tiles.length) return
    opened.current = true
    const i = [...live].at(-1)
    if (i === undefined || !onAir || pending || cursor) return
    start(onAir.first)
    select(i)
  }, [c.loading,tiles,live])

  async function take(i:number) {
    const t = tiles[i]
    if (single && live.has(i)) {
      choose(i,t.number)
      if (enabled) await hide()
    } else if (t.missing || !enabled) pick(i)
    else {
      choose(i,t.number)
      if (!await show(t.verse)) prepare(t.verse)
    }
  }
  function choose(i:number,from:number) {
    start(from)
    select(i)
    group(false)
    inform('')
  }
  function pick(i:number,extend=false,from?:number) {
    const t = tiles[i]
    if (!t) return
    const a = from ?? (extend && anchor ? anchor : t.number)
    choose(i,a)
    const min = Math.min(a,t.number), max = Math.max(a,t.number)
    const value = min === max ? t.verse : combine(rows,min,max)
    if (value && !rows.some(v => v.number>=min && v.number<=max && parallel && !v.parallel_text)
        && Math.max(value.text.length,value.parallel_text?.length ?? 0)<=1600) {
      prepare(value)
      return value
    }
  }
  // Второй Enter в поиске. Пока глава открывается, показ ждёт её стих.
  function confirm() {
    if (pending) seek({...pending,show:true})
    else if (ready && enabled && !selectionLive) void show(ready)
  }
  function navigate(name:string,n:number,target?:number) {
    select(-1)
    start(0)
    inform('')
    seek(target ? {first:target,last:target} : undefined)
    c.setBook(name)
    c.setNumber(n)
  }
  function changeVersion(name:string,other:string) {
    seek(tile ? {first:anchor,last:tile.number,origin:{book,chapter:number}} : undefined)
    select(-1)
    start(0)
    inform('')
    c.switchEdition(name)
    c.second(other)
  }
  async function save(add_to_plan:boolean) {
    if (!selected || !enabled || missing) return
    inform('')
    const done = await command({action:'library',operation:{kind:'create_passage',title:selected.reference.slice(0,100),
      translation,parallel:parallel || undefined,book,chapter:number,first,last,merge,add_to_plan}})
    if (done) inform(add_to_plan ? uiText("Добавлено в план") : uiText("Сохранено в библиотеке"))
  }

  return <main className="deck-panel bible-workspace" aria-label={uiText("Библия")} onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (expanded) expand(false); else close() }
  }}>
    <div className="bw-top">
      <div className="bw-lookup">
        <BookPicker {...{book,number,rows,translation}} shelf={c.shelf} problem={c.catalogError || c.problem}
          verse={tile?.number} retry={c.retry} choose={navigate} request={request?.verse || request?.query ? undefined : request}/>
        <Bible central focus searchRequest={request?.query ? request : undefined} onConfirm={selectionLive && !pending ? undefined : confirm} canImport={!state.armed && connected}
          onSelect={open} onImported={c.retry}
          plan={state.library ? {id:state.library.plan_id,translation,parallel,enabled,command,inform,error} : undefined}/>
      </div>
      <div className="bw-line bw-versions">
        <select disabled={!connected} aria-label={uiText("Перевод главы")} value={translation} onChange={e => {
          const name = e.target.value
          fields.setTranslation(name)
          remember(name)
          changeVersion(name,parallel === name ? '' : parallel)
        }}>{c.versions.map(v => <option key={v}>{v}</option>)}</select>
        <div className="bw-parallel">
          <select ref={parallelField} disabled={!connected} aria-label={uiText("Второй перевод")} value={parallel}
            onChange={e => changeVersion(translation,e.target.value)}>
            <option value="">{parallel ? uiText("Без второго перевода") : uiText("+ Второй перевод")}</option>
            {c.versions.filter(v => v!==translation).map(v => <option key={v}>{v}</option>)}
          </select>
          {parallel && <button type="button" disabled={!connected}
            aria-label={uiText("Убрать второй перевод")} title={uiText("Убрать второй перевод")} onClick={() => {
              changeVersion(translation,'')
              parallelField.current?.focus()
            }}><X size={16}/></button>}
        </div>
        <div className="bw-switch">
          <button title={uiText("Недавние показы")} aria-label={uiText("Недавние показы")} aria-pressed={expanded}
            onClick={() => expand(!expanded)}><History size={16}/></button>
          <VerseDesigner media={state.program.media} templates={state.verse_templates} enabled={enabled} initial="audience" verse={ready}
            save={templates => command({action:'save_verse_templates',templates})} error={error}/>
          <button onClick={close} aria-label={uiText("Вернуться к слайдам")} title={uiText("Вернуться к слайдам · Ctrl+K")}><X size={17}/></button>
        </div>
      </div>
      {expanded && <div className="bw-recent">{!history.length && uiText("Здесь появятся показанные стихи.")}
        {history.map(v => <button key={v.reference+v.translation} onClick={() => open(v)}>{v.reference} · {v.translation}</button>)}</div>}
    </div>
    {c.loading ? <p>{uiText("Открываю…")}</p> : c.problem ?
      <p role="alert">{c.problem} <button onClick={c.retry}>{uiText("Повторить")}</button></p> : <>
        <div className="bw-line bw-chapter">
          <div className="bw-group">
            <button aria-label={uiText("Предыдущая глава")} title={uiText("Предыдущая глава")} disabled={position<=0 || !connected}
              onClick={() => navigate(book,chapters[position-1])}><ChevronLeft size={16}/></button>
            <strong>{uiText("Глава ")}{number}</strong>
            <button aria-label={uiText("Следующая глава")} title={uiText("Следующая глава")} disabled={position<0 || position+1>=chapters.length || !connected}
              onClick={() => navigate(book,chapters[position+1])}><ChevronRight size={16}/></button>
          </div>
          {!reading && <div className="bw-group bw-zoom">
            <button title={uiText("Уменьшить слайды")} aria-label={uiText("Уменьшить слайды")} disabled={smaller<160}
              onClick={() => scale(smaller)}><ZoomOut size={16}/></button>
            <input type="range" className="thumbnail-zoom" aria-label={uiText("Размер слайдов стихов")}
              min="160" max="800" value={zoom} onChange={e => scale(+e.target.value)}/>
            <button title={uiText("Увеличить слайды")} aria-label={uiText("Увеличить слайды")} disabled={columns===1 || larger>800}
              onClick={() => scale(larger)}><ZoomIn size={16}/></button>
          </div>}
          <div className="bw-switch">
            <button aria-pressed={!reading} onClick={() => read(false)}>{uiText("Слайды")}</button>
            <button aria-pressed={reading} onClick={() => read(true)}>{uiText("Чтение")}</button>
          </div>
        </div>
        <VerseTiles {...{tiles,index,first,last,reading,zoom,live,routes,pick,measure}} removable={single}
          following={selectionLive && !!state.program.overlay}
          templates={state.verse_templates} take={i => void take(i)}/>
        <div className="bw-line bw-actions">
          <strong>{selected?.reference || uiText("Выберите стих")}</strong>
          {range && <label><input type="checkbox" checked={merge} onChange={e => group(e.target.checked)}/>{uiText(" Вместе")}</label>}
          <AudienceTheme disabled={!enabled} apply={async (audience,name) => {
            inform('')
            const saved = await command({action:'save_verse_templates',templates:{...state.verse_templates,audience}})
            if (saved) inform(uiText("Следующий показ в зале · ") + name)
          }}/>
          <button disabled={!enabled || !selected || missing || (merge && tooLong)} onClick={() => save(false)}>{uiText("В библиотеку")}</button>
          <button disabled={!enabled || !selected || missing || (merge && tooLong)} onClick={() => save(true)}>{uiText("+ В план")}</button>
          <button className="bw-show" data-live={selectionLive} disabled={!enabled || (!ready && !selectionLive)}
            onClick={event => {
              if (event.detail > 1) return
              if (selectionLive) void hide()
              else if (ready) void show(ready)
            }}>{selectionLive ? <><EyeOff size={15}/>{uiText("Снять с экрана")}</> : <><ArrowRight size={15}/>{uiText("Показать")}</>}</button>
        </div>
        <small>{missing ? uiText("Во втором переводе нет пары. Выберите другой перевод.") : tooLong ? uiText("Сохраните по стихам.") :
          range && !selected ? uiText("В диапазоне пропущен стих.") : uiText("Щелчок — показать, повторный — снять · ПКМ — подготовить · Shift — диапазон")}</small>
      </>}
    {(notice || error || !connected) && <p role="status">{!connected ? uiText("Нет связи. Показ недоступен.") : error || notice}</p>}
  </main>
}
