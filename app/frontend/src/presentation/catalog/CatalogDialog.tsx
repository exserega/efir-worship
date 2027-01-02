import { closingQuote, uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import type { CatalogSong, Setlist } from '../../transport/catalog'
import { Highlight } from './Highlight'
import { prepareEntry } from './search'
import { songTitle } from '../editor/songHeading'
import { defaultSongLines } from '../editor/songBreaks'
import { SongFrames, SongPreview } from './SongPreview'
import { useBackdrop } from '../useBackdrop'

export type Detail = {kind:'song';song:CatalogSong;edition?:number;sample?:string;term?:string} | {kind:'new';query?:string} |
  {kind:'list';item:Setlist;rows:(CatalogSong|undefined)[]}

interface Props {
  local?:CatalogSong
  bind?:(song:CatalogSong,id:string)=>Promise<void>
  saving?:boolean
  detail: Detail
  plan:string
  enabled:boolean
  error:string
  onClose:() => void
  apply:(rows:CatalogSong[], mode:'append'|'open'|'save', edit?:boolean|'reflow', count?:number, target?:{new_plan:string; setlist_id:string}) => Promise<boolean>
}

export function CatalogDialog({local,bind,detail,plan,enabled,error,onClose,apply,saving=false}:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const base = detail.kind === 'song' ? detail.song : undefined
  const [edition,choose] = useState(detail.kind==='song' ? detail.edition ?? 0 : 0)
  const song = base?.editions?.[edition]?.song ?? base
  const list = detail.kind === 'list' ? detail.item : undefined
  const [planTitle,changePlan] = useState(list?.title.slice(0,100) ?? '')
  const [creating,create] = useState(false)
  const query = detail.kind === 'new' ? detail.query?.trim() : undefined
  const initial = query && query.length <= 100 ? query : ''
  const [name,rename] = useState(initial)
  const [text,change] = useState('')
  const [count,split] = useState<number>(defaultSongLines)
  const [confirm,discard] = useState(false)
  const fresh = detail.kind === 'new'
  const draft = {id:'',title:name,text}
  let warning = ''
  let frames
  if (fresh || song?.version && !song.presentation) {
    try { frames = prepareEntry(song || draft,count).frames }
    catch (e) { warning = (e as Error).message }
  }
  const [partial, allowPartial] = useState(false)
  const available = detail.kind === 'list' ? detail.rows.filter((s,i):s is CatalogSong =>
    !!s?.text && !detail.item.items[i].unresolved) : []
  const placeholders = detail.kind==='list' && detail.rows.some(s=>s && !s.text) &&
    detail.rows.every((s,i)=>s && !detail.item.items[i].unresolved)
  const missing = detail.kind === 'list' && detail.rows.some((s,i) => !s?.text || detail.item.items[i].unresolved)
  useLayoutEffect(() => {
    const modal = dialog.current!
    modal.showModal()
    if (detail.kind === 'new') modal.querySelector<HTMLElement>(initial ? 'textarea' : 'input')?.focus()
    return () => modal.close()
  }, [])
  function close() {
    if (saving) return
    if (name !== initial || text) discard(true)
    else onClose()
  }
  const options = (fresh || frames || detail.kind === 'list' && available.some(s => !s.presentation)) &&
    <label>{list ? uiText("Новые песни") : uiText("Разбивка")}<select disabled={saving} value={count} onChange={e => split(Number(e.target.value))}>
      {[1,2,3,4].map(n => <option key={n} value={n}>{n} {n === 1 ? uiText("строка") : uiText("строки")}{uiText(" на слайде")}</option>)}
      <option value={0}>{uiText("По строфам, до 4 строк")}</option>
    </select></label>
  const backdrop = useBackdrop(() => { if (enabled && !confirm && !creating) close() })
  return <dialog ref={dialog} {...backdrop} className="song-reader" data-kind={detail.kind} aria-labelledby="song-reader-title"
    onCancel={event => { event.preventDefault(); if (confirm) discard(false); else close() }}>
    <div className="song-reader-body">
      <header><h2 id="song-reader-title">{base?.title || list?.title || uiText("Новая песня")}</h2>
        <button type="button" className="button" disabled={saving} onClick={close}>{uiText("Закрыть")}</button></header>
      {fresh && <>
        <label>{uiText("Название")}<input readOnly={saving} maxLength={100} value={name} onChange={e => rename(e.target.value)}/></label>
        <label className="song-words">{uiText("Текст по разделам")}<textarea readOnly={saving} value={text}
          placeholder={uiText("Куплет 1\nСлова песни…\n\nПрипев\nСлова припева…")} onChange={e => {
            const parsed = !name.trim() && songTitle(e.target.value)
            if (parsed) rename(parsed.title)
            change(parsed ? parsed.text : e.target.value)
          }}/></label>
      </>}
      {song && <>
        {base?.editions && <label className="reader-editions">{uiText("Версия")}
          <select aria-label={uiText("Версия песни")} value={edition} onChange={e => choose(Number(e.target.value))}>
            {base.editions.map(({song:row,label},i) => <option key={i} value={i}>
              {i===0 ? uiText("Основная") : uiText("Вариант ")+i} · {row.version ? 'Agape' : row.imported ? uiText("Копия Agape") : uiText("Местная")}
              {label && ' · '+label} · {row.title}
            </option>)}
          </select>
        </label>}
        <small>{song.version ? 'Agape' : uiText("Местная презентация")}{song.presentation ? uiText(" · В плане используется подготовленная копия") : ''}</small>
        {bind && song.version && !song.variant && (song.manual && song.presentation ?
          <button className="button" disabled={!enabled} onClick={()=>bind(song,song.presentation!)}>{uiText("Отменить ручную привязку")}</button>
          : !song.presentation && local && <details key={song.id}><summary>{uiText("Сверить с открытой песней «")}{local.title}{closingQuote}</summary>
            <div className="setlist-compare">
              <div>{uiText("В Agape")}<pre>{song.text}</pre></div>
              <div>{uiText("На пульте")}<pre>{local.slide_text || local.text}</pre></div>
            </div>
            <button type="button" className="button" disabled={!enabled} onClick={()=>bind(song,local.id)}>
              {uiText("Использовать оформление «")}{local.title}{uiText("» при добавлении")}</button>
          </details>)}
        {song.changed && <p>{uiText("Источник изменился. В плане останется подготовленная копия. Для сверки откройте песню и нажмите «Языки песни».")}</p>}
        {detail.kind==='song' && detail.sample && edition===detail.edition &&
          <div className="song-found"><Highlight text={detail.sample} query={detail.term ?? ''}/></div>}
        <SongPreview key={edition} song={song.slide_text ? {...song,text:song.slide_text} : song} frames={frames}>{options}</SongPreview>
        {(song.chords || song.key) && <details><summary>{uiText("Тональность и аккорды")}</summary>
          <pre>{song.key}{"\n"}{song.chords}</pre></details>}
      </>}
      {!song && options}
      {fresh && frames && <details open={query !== undefined}><summary>{uiText("Предпросмотр · ")}{frames.length}</summary>
        {frames.some(f=>f.disabled) && <p>{uiText("Последний слайд с авторами и лицензией пропускается при показе.")}</p>}
        <SongFrames frames={frames}/></details>}
      {detail.kind === 'list' && <>
        <small>{detail.item.events.join(' · ') || uiText("Без привязки к событию")}</small>
        <ol>{detail.rows.map((row,i) => <li key={i}>
          {row?.title || uiText("Песня не найдена")}
          {!row?.text && <strong>{uiText(" · Нет текста")}</strong>}
          {row?.changed && <small>{uiText(" · Новая версия Agape")}</small>}
          {detail.item.items[i].attachments.map((s,j) => <div key={j}><small>{uiText("Вставка · ")}{s}</small></div>)}
          {detail.item.items[i].unresolved && <strong>{uiText("Проверьте вставку в Agape")}</strong>}
        </li>)}</ol>
        {placeholders && <button className="button" disabled={!enabled}
          onClick={()=>apply(detail.rows.filter((s):s is CatalogSong=>!!s),'append',false,count)}>
          {uiText("Добавить все позиции, без слов оставить пустыми")}</button>}
        {missing && <><p role="alert">{uiText("В списке есть недоступный материал.")}</p>
          {available.length > 0 && <label><input type="checkbox" checked={partial}
            onChange={e => allowPartial(e.target.checked)}/>{uiText("Добавить только доступные песни (")}{available.length}{uiText(" из ")}{detail.rows.length})</label>}</>}
      </>}
      {creating && <label>{uiText("Название плейлиста")}<input autoFocus maxLength={100} value={planTitle}
        onChange={event => changePlan(event.target.value)}/></label>}
      {!creating && <small className="reader-plan" title={plan}>{uiText("В план «")}{plan}{closingQuote}</small>}
      {(error || warning && (!fresh || name && text)) && <p role="alert">{error || warning}</p>}
      {confirm ? <footer>
        <button className="button" onClick={() => discard(false)}>{uiText("Продолжить правку")}</button>
        <button className="button" onClick={onClose}>{uiText("Отбросить правки")}</button>
      </footer> : <footer>
        {list && !missing && list.items.length > 0 && <button className="button"
          disabled={!enabled || creating && !planTitle.trim()}
          onClick={() => creating ? apply(available,'append',false,count,{new_plan:planTitle.trim(),setlist_id:list.id}) : create(true)}>
          {creating ? uiText("Создать план") : uiText("Создать план служения…")}</button>}
        {creating && <button className="button" onClick={() => create(false)}>{uiText("Отмена")}</button>}
        {fresh && <>
          <button className="button" disabled={!enabled || !!warning}
            onClick={() => apply([draft],'save',false,count)}>{uiText("Только сохранить")}</button>
          <button className="button" disabled={!enabled || !!warning}
            onClick={() => apply([draft],'open',true,count)}>{uiText("Сохранить и редактировать")}</button>
        </>}
        {song && <>
          {(song.presentation || !song.version) && <button className="button" disabled={!enabled}
            onClick={() => apply([song],'open','reflow')}>{uiText("Изменить разбивку…")}</button>}
          <button className="button" disabled={!enabled || !!warning} onClick={() => apply([song],'open',false,count)}>{uiText("Открыть в сетке")}</button>
          <button className="button" disabled={!enabled || !!warning}
            onClick={() => apply([song],'open',true,count)}>{uiText("Редактировать")}</button>
        </>}
        <button hidden={creating} className="button song-primary" disabled={!enabled || !!warning || missing && !partial || list?.items.length === 0}
          onClick={() => apply(detail.kind === 'list' ? available : [song || draft],'append',false,count)}>
          {fresh ? uiText("Сохранить и добавить в план") : list ? uiText("Добавить в конец плана") : uiText("Добавить в план")}
        </button>
      </footer>}
    </div>
  </dialog>
}
