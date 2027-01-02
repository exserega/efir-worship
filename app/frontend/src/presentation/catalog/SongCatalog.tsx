import { closingQuote, countLabel, numberSign, numberLabel, uiText, uiLocale } from '../../i18n.ts'
import { label } from '../languages/types'
import { Highlight } from './Highlight'
import { CareButton } from '../care/SongCare.tsx'
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Check, Copy, Eye, ListPlus, Plus, RefreshCw, Search, SquarePen } from 'lucide-react'
import { hasCatalog, type useCatalog, type CatalogSong, type Setlist } from '../../transport/catalog'
import type { LibraryOperation, LibraryView } from '../libraryProtocol'
import { catalogIndex, findLists, findSongs, prepareEntry } from './search'
import { CatalogDialog, type Detail } from './CatalogDialog'
import { useRowMenu } from '../rail/RowMenu'
import { copyName, fileActions, type Action } from '../rail/actions'
import { layoutEntries } from './layout'
import { PlanChanges } from './PlanChanges'
import { dragEntries, useSelection } from '../rail/planDrag'
import './catalog.css'

export type Source = 'songs' | 'lists' | 'materials'
interface Props {
  catalog:ReturnType<typeof useCatalog>
  classic:boolean
  source:Source
  select:(s:Source) => void
  library:LibraryView
  children:ReactNode
  enabled:boolean
  error:string
  command:(operation:LibraryOperation, edit?:boolean|'reflow') => Promise<boolean>
}

function size(n:number) {
  return countLabel(n, uiText('песня'), uiText('песни'), uiText('песен'))
}

const labels = {materials:uiText("Материалы"),lists:uiText("Сет-листы"),songs:uiText("Песни")}

function languageList(song:CatalogSong) {
  if (song.stale_phrases) return uiText("Сверить · ")
  const phrases = song.phrasesV1?.phrases ?? []
  const codes = song.languages ?? [...new Set(phrases.flatMap(p=>Object.keys(p.texts)))]
  const partial = song.incomplete || phrases.some(p=>codes.some(c=>!p.texts[c]))
  return codes.length ? codes.map(label).join('/') + (partial ? uiText(" неполный") : '') + ' · ' : ''
}

export function SongCatalog(props:Props) {
  return props.classic ? <>{props.children}</> : <Sources {...props}/>
}

function Sources({catalog,source,select,children,library,enabled,error,command}:Props) {
  const menu = useRowMenu(enabled,error,command)
  const data = catalog.data
  const available = hasCatalog(data)
  const [where, filter] = useState('all')
  useEffect(() => {
    if (!available && (where === 'agape' || where === 'copies')) filter('all')
  }, [available,where])
  const [archive, archived] = useState(false)
  const [queries, change] = useState({songs:'', lists:'', materials:''})
  const [detail, show] = useState<Detail>()
  const [note, notify] = useState('')
  const [failed, fail] = useState(false)
  const [saved, mark] = useState('')
  useEffect(() => {
    if (failed || !note) return
    const timer = window.setTimeout(() => { notify(''); mark('') }, 2300)
    return () => window.clearTimeout(timer)
  }, [note, failed])
  const search = useRef<HTMLInputElement>(null)
  const results = useRef<HTMLDivElement>(null)
  const list = source === 'lists'
  const query = queries[source]
  const byId = useMemo(() => new Map(data?.songs.map(s => [s.id,s])), [data])
  const index = useMemo(() => catalogIndex(data,where),[data,where])
  const songs = useMemo(() => findSongs(index,query),[index,query])
  const titles = songs.filter(row=>row.rank<3).length
  const similar = songs.filter(row=>row.rank===5).length
  const lyrics = songs.length-titles-similar
  const keyOf = (song:CatalogSong) => (song.version ? 'a' : 'l') + song.id
  const selection = useSelection(songs.map(row => keyOf(row.song)))
  function group(song:CatalogSong) {
    const keys = selection.group(keyOf(song))
    return keys.length === 1 ? [song] : songs.filter(row => keys.includes(keyOf(row.song))).map(r => r.song)
  }
  const lists = useMemo(() => findLists(data?.lists ?? [],query,archive,byId),[data,query,archive,byId])
  const plan = library.plans.find(p => p.id === library.plan_id)!
  const stamp = data?.synced && new Date(data.synced).toLocaleString(uiLocale,{dateStyle:'short',timeStyle:'short'})
  const status = catalog.error || (catalog.requested || data?.syncing ? uiText("Обновление…") : data?.failed ? uiText("Нет связи с Agape")
    : !data ? uiText("Загрузка…") : !data.configured ? stamp ? uiText("Локальная копия") : uiText("Agape не подключён")
    : stamp ? 'Agape' : uiText("Получаем данные…"))
  function open(value:Detail) { fail(false); notify(''); show(value) }
  function openList(item:Setlist) {
    open({kind:'list',item,rows:item.items.map(i => byId.get(i.song))})
  }
  async function apply(rows:CatalogSong[], mode:'append'|'open'|'save', edit:boolean|'reflow'=false, count?:number,
      target:{new_plan?:string; destination?:string; localTitle?:string; before?:string; setlist_id?:string}={}) {
    if (!enabled || !data) return false
    fail(false)
    notify('')
    try {
      const {localTitle,...place} = target
      const entries = await layoutEntries(rows.map(s => {
        const entry = prepareEntry(s,count)
        return localTitle ? {title:localTitle,frames:entry.frames} : entry
      }))
      const ok = await command({kind:'catalog_add',mode,entries,plan_id:plan.id,scope:data.scope,...place},edit)
      if (!ok) { fail(true); return false }
      show(undefined)
      selection.clear()
      if (target.new_plan) notify(uiText("Создан план · ") + target.new_plan)
      else if (target.destination) notify(uiText("Добавлено в план · ") + library.plans.find(p => p.id === target.destination)?.title)
      else if (mode === 'append') {
        notify(rows.length === 1 ? uiText('Добавлено · ') + numberSign + (place.before ? library.items.findIndex(i => i.id === place.before)+1 : library.items.length+1) : uiText("Добавлено песен · ") + rows.length)
        mark(rows.length === 1 ? rows[0].id : '')
        requestAnimationFrame(() => {
          const deck = document.querySelector('.catalog-plan-items .catalog-entries')
          if (deck && !place.before) deck.scrollTop = deck.scrollHeight
          search.current?.focus({preventScroll:true})
          search.current?.select()
        })
      } else if (mode === 'save') notify(uiText("Песня сохранена"))
      return true
    } catch (e) { fail(true); notify((e as Error).message); return false }
  }
  const destinations = library.plans.filter(p => !p.archived && p.id !== plan.id)
  function targets(rows:CatalogSong[]):Action[] {
    const actions:Action[] = [{label:uiText("Добавить в текущий план"),icon:Plus,run:() => apply(rows,'append')}]
    if (library.item_id) {
      const next = library.items[library.items.findIndex(i => i.id === library.item_id)+1]
      actions.push({label:uiText("Добавить следующей"),icon:ListPlus,run:() => apply(rows,'append',false,undefined,{before:next?.id})})
    }
    if (destinations.length) actions.push({label:uiText("Добавить в другой план…"),icon:ListPlus,
      input:'choice',options:destinations,submit:uiText("Добавить"),
      run:destination => apply(rows,'append',false,undefined,{destination})})
    return actions
  }
  function songActions(song:CatalogSong, edition:number, sample:string, term:string):Action[] {
    const actions:Action[] = [{label:uiText("Посмотреть текст"),icon:Eye,run:() => open({kind:'song',song,edition,sample,term})}]
    const file = library.presentations.find(f => f.id === (song.version ? song.presentation : song.id))
    if (file) return [...actions,...fileActions(library,file,command,menu.history)]
    if (song.text) {
      actions.push({label:uiText("Редактировать песню"),icon:SquarePen,run:() => apply([song],'open',true)})
      if (!song.changed) actions.push(...targets([song]))
      actions.push({label:uiText("Создать местную копию…"),icon:Copy,input:'title',initial:copyName(song.title),
        hint:uiText("Копия появится в разделе «Местные» и не будет связана с обновлениями Agape."),
        submit:uiText("Создать"),divide:true,run:localTitle => apply([song],'save',false,undefined,{localTitle})})
    }
    return actions
  }
  function listActions(item:Setlist):Action[] {
    const actions:Action[] = [{label:uiText("Посмотреть состав"),icon:Eye,run:() => openList(item)}]
    const rows = item.items.map(i => byId.get(i.song)).filter((s):s is CatalogSong => !!s?.text)
    if (!rows.length || rows.length !== item.items.length || item.items.some(i => i.unresolved)) {
      actions.push({label:uiText("Проверить недоступные песни…"),icon:ListPlus,run:() => openList(item)})
      return actions
    }
    actions.push(...targets(rows),{label:uiText("Создать план для правки…"),icon:SquarePen,input:'title',
      initial:item.title.slice(0,100),submit:uiText("Создать план"),divide:true,
      hint:uiText("Откроется новый план в «Эфире». Порядок и состав можно менять. Сет-лист Agape сохранится."),
      run:new_plan => apply(rows,'append',false,undefined,{new_plan,setlist_id:item.id})})
    return actions
  }
  const message = note || (failed ? error || uiText("Не удалось сохранить. Проверьте подключение и повторите.") : '')
  const issue = failed || data?.failed || catalog.error
  const feedback = message || (issue || !data || data.syncing || catalog.requested ? status : '')
  return <section className="catalog-source" onKeyDown={event => {
    if (event.ctrlKey && event.code === 'Comma') return
    if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))
      event.stopPropagation()
  }}>
    {menu.menu}
    <nav aria-label={uiText("Источники")}>{(Object.keys(labels) as Source[]).filter(s => available || s !== 'lists').map(s =>
      <button type="button" key={s} aria-pressed={s === source} onClick={() => {
        notify(''); fail(false); mark(''); select(s)
      }} onKeyDown={event => {
        // После щелчка по вкладке сразу набирают название. Буквы идут в поиск, а не гасят экран зала.
        if (source === 'materials' || event.ctrlKey || event.metaKey || event.altKey || !/^[\p{L}\p{N}]$/u.test(event.key)) return
        event.stopPropagation()
        search.current?.focus()
      }}>{labels[s]}</button>)}</nav>
    {source === 'materials' ? <div className="song-folders">{children}</div> : <>
      <div className="song-find">
        <label><Search size={14}/><input type="search" ref={search} value={query}
          aria-label={list ? uiText("Поиск сет-листов") : uiText("Название или строка песни")}
          placeholder={list ? uiText("Название, дата, песня") : uiText("Название, слова, перевод")}
          onChange={event => {
            change({...queries,[source]:event.target.value})
            fail(false); notify(''); mark('')
            results.current?.scrollTo(0,0)
          }} onKeyDown={e => {
            if (e.key === 'ArrowDown' || e.key === 'Enter') {
              e.preventDefault()
              const first = results.current?.querySelector('button')
              if (e.key === 'Enter') first?.click()
              else first?.focus()
            }
          }}/></label>
        {!list && <CareButton compact enabled={enabled} error={error} command={command}/>}
        {available && <button type="button" className="icon-button" disabled={!data?.configured || data.syncing || catalog.requested}
          aria-label={uiText("Обновить Agape")} title={[data?.configured ? uiText("Обновить Agape") : status,stamp].filter(Boolean).join(' · ')}
          onClick={() => { notify(''); fail(false); void catalog.refresh() }}><RefreshCw size={14}/></button>}
      </div>
      <div className="song-tools">
        {list ? <><button aria-pressed={!archive} onClick={() => archived(false)}>{uiText("Активные")}</button>
          <button aria-pressed={archive} onClick={() => archived(true)}>{uiText("Архив")}</button></>
          : <><select aria-label={uiText("Источник песен")} value={where} onChange={e => { filter(e.target.value); notify(''); fail(false); mark('') }}>
            <option value="all">{uiText("Все песни")}</option><option value="local">{uiText("Местные")}</option>
            {available && <><option value="agape">Agape</option><option value="copies">{uiText("Копии Agape")}</option></>}
          </select><button id="catalog-new-song" disabled={!enabled} onClick={() => open({kind:'new'})}>{uiText("Новая песня")}</button></>}
        <small>{list ? lists.length : songs.length}</small>
      </div>
      {list && data && <PlanChanges library={library} lists={data.lists} songs={data.songs} scope={data.scope}
        command={command} enabled={enabled}/>}
      <div ref={results} className="catalog-matches" key={source + where + archive} onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); search.current?.focus() }
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const all = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('.song-result'))
        const index = all.indexOf(document.activeElement as HTMLButtonElement)
        if (index === 0 && e.key === 'ArrowUp') search.current?.focus()
        else all[index + (e.key === 'ArrowDown' ? 1 : -1)]?.focus()
      }}>
        {list ? lists.map(item => <button className="song-result" key={item.id}
          {...menu.row(item.title, () => listActions(item))}
          title={[item.title,...item.events].join('\n')} onClick={() => openList(item)}>
          <span><Highlight text={item.title} query={query}/></span>
          <small>{size(item.items.length)} · {item.events[0] || uiText("Без события")}</small></button>)
          : songs.map(({song,heading,detail,rank,hasLyrics,sample,term,edition},i) => <Fragment key={keyOf(song)}>
            {query.trim() && i===0 && titles>0 && <div className="song-match-group">{uiText("По названию · ")}{titles}</div>}
            {i===titles && lyrics>0 && <div className="song-match-group">{uiText("По тексту и переводам · ")}{lyrics}</div>}
            {i===titles+lyrics && <div className="song-match-group">{uiText("Похожие · ")}{similar}</div>}
            <div className="catalog-track">
            <button className="song-result" {...menu.row(song.title, () => songActions(song,edition,sample,term))} title={heading + '\n' + detail}
              draggable={enabled && !!song.text && !song.changed} data-multi={selection.current.includes(keyOf(song))}
              onDragStart={e => {
                const rows = group(song)
                if (rows.some(s => s.changed || !s.text)) {
                  e.preventDefault()
                  fail(true)
                  notify(uiText("Проверьте изменения и недоступные песни."))
                  return
                }
                try { dragEntries(e,rows.map(s => prepareEntry(s)),data?.scope) }
                catch (error) { e.preventDefault(); fail(true); notify((error as Error).message) }
              }}
              onClick={e => { if (!selection.toggle(e,keyOf(song))) open({kind:'song',song,edition,sample,term}) }}>
              <span className="song-title"><strong>
                {rank === 5 && <b>{uiText("Возможно · ")}</b>}
                {heading !== song.title && <>{numberLabel}<Highlight text={song.title} query={query}/> · </>}
                <Highlight text={heading} query={query}/>{!hasLyrics && uiText(" · Нет текста")}</strong>
                <span className="song-origin" data-updated={song.changed}
                  title={song.changed ? uiText("В Agape доступна новая версия") : undefined}>
                  {!query.trim() && languageList(song)}{song.editions && <b title={uiText("Выберите версию в карточке песни")}>{countLabel(song.editions.length, uiText('верс. ·', 'one'), uiText('верс. ·'))} </b>}
                  {song.version ? song.changed ? 'Agape ↑' : 'Agape' : song.imported ? uiText("Копия") : uiText("Местная")}
                </span>
              </span>
              {sample && <small className="song-excerpt">
                {edition>0 && <b>{uiText("Вар. ")}{edition} · </b>}<Highlight text={sample} query={term}/>
              </small>}
            </button>
            <button className="icon-button" disabled={!enabled || !song.text} aria-label={uiText("В план · ") + song.title}
              title={uiText("Добавить в план «") + plan.title + closingQuote} onClick={() => {
                const rows = group(song)
                const check = rows.find(s => s.changed || !s.text)
                if (check) open({kind:'song',song:check})
                else void apply(rows,'append')
              }}>
              {saved === song.id ? <Check size={16}/> : <Plus size={17}/>}</button>
            </div>
          </Fragment>)}
        {data && !(list ? lists : songs).length && <p>{query ? uiText("Совпадений нет") :
          list ? archive ? uiText("Архив пуст") : uiText("Нет активных сет-листов") : uiText("В этом источнике нет песен")}</p>}
      </div>
      {feedback && <div role="status" className={'catalog-status' + (issue ? ' issue' : '')}
        title={feedback}>{feedback}</div>}
      {detail && <CatalogDialog local={data?.local.find(s=>s.id===library.presentation_id)}
        bind={async (song,id)=>{
          if (data && song.version && await command({kind:'bind_song',scope:data.scope,version:song.version,
            external:song.id,presentation_id:id,unlink:!!song.manual})) {
            show(undefined)
            notify(song.manual?uiText("Привязка отменена"):uiText("Оформление связано с песней Agape"))
          }
        }} detail={detail} plan={plan.title} enabled={enabled} error={message}
        onClose={() => {show(undefined); notify(''); fail(false)}} apply={apply}/>}
    </>}
  </section>
}
