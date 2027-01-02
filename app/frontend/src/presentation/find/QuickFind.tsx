import { closingQuote, numberSign, uiText } from '../../i18n.ts'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Plus, Search } from 'lucide-react'
import { useCatalog, type CatalogSong } from '../../transport/catalog'
import { useFindSource, type FindScope } from '../../transport/find'
import type { Slide } from '../../protocol'
import type { LibraryOperation, LibraryView } from '../libraryProtocol'
import { catalogIndex, prepareEntry } from '../catalog/search'
import { CatalogDialog } from '../catalog/CatalogDialog'
import { layoutEntries } from '../catalog/layout'
import { assets, documents, songs, type Hit } from './results'
import { foundSlide } from './foundSlide'
import { operation, type Intent } from './operations'
import { Highlight, Preview } from './Preview'
import { useFindGeometry } from './FindGeometry'
import { looksLikeReference } from './reference'
import { useBackdrop } from '../useBackdrop'
import './quick-find.css'

const labels = {songs:uiText("Тексты песен"), plans:uiText("Плейлисты"), media:uiText("Медиа"), audio:uiText("Аудио"), presentations:uiText("Презентации")}
const scopes = Object.keys(labels) as FindScope[]
const hints = {
  songs:uiText("Название или строка песни"), plans:uiText("Название, дата или песня из плана"),
  media:uiText("Название файла или папки"), audio:uiText("Название дорожки или папки"), presentations:uiText("Название или текст слайда"),
}
type Props = {
  library:LibraryView
  enabled:boolean
  connected:boolean
  error:string
  command:(operation:LibraryOperation, edit:boolean, start?:(slides:Slide[])=>string|undefined)=>Promise<boolean>
  searchBible:(query:string)=>void
  close:()=>void
}

export function QuickFind({library,enabled,connected,error,command,searchBible,close}:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [scope,choose] = useState<FindScope>('songs')
  const [query,search] = useState('')
  const [cursor,select] = useState(0)
  const [limit,show] = useState(60)
  const [busy,wait] = useState(false)
  const [failure,fail] = useState('')
  const [notice,inform] = useState('')
  const [expanded,expand] = useState(false)
  const [creating,create] = useState(false)
  const catalog = useCatalog(library.catalog_version)
  const source = useFindSource(scope,library.catalog_version)
  const index = useMemo(() => catalogIndex(catalog.data),[catalog.data])
  const rows = useMemo(() => {
    if (scope === 'songs') return songs(index,query)
    if (!source.data) return []
    if (scope === 'plans' || scope === 'presentations')
      return documents(library,scope === 'plans',source.data?.contents ?? {},query)
    return assets(source.data?.files ?? [],query)
  },[scope,index,source.data,library,query])
  const problem = scope === 'songs' ? catalog.error : source.data?.error
  const loading = !problem && (scope === 'songs' ? !catalog.data : !source.data)
  const reference = looksLikeReference(query)
  const current = Math.min(cursor,rows.length-1)
  const hit = rows[current]
  const geometry = useFindGeometry(!!hit && !expanded)
  const plan = library.plans.find(p => p.id === library.plan_id)
  const selected = library.items.findIndex(row => row.id === library.item_id)
  const warning = hit?.kind === 'song' && (hit.song.changed ? uiText("В Agape есть изменения. Сверьте версии во вкладке «Песни».")
    : !hit.song.text ? uiText("У песни нет текста.") : '')
  const blocked = !enabled || busy || !!warning

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  },[])
  useLayoutEffect(() => {
    if (!creating) input.current?.select()
  },[creating])
  useLayoutEffect(() => {
    dialog.current?.querySelector('[aria-selected=true]')?.scrollIntoView({block:'nearest'})
  },[current,scope,query,hit?.id,expanded,geometry.frame.height,geometry.narrow])

  function reset(next:FindScope, value:string) {
    choose(next)
    search(value)
    select(0)
    show(60)
    fail('')
    inform('')
    expand(false)
  }
  function changeScope(next:FindScope) {
    reset(next,query)
    input.current?.focus()
    input.current?.select()
  }
  function dismiss() {
    if (geometry.cancel() || busy) return
    if (expanded) { expand(false); input.current?.focus() }
    else close()
  }
  async function submit(prepare:()=>Promise<LibraryOperation>, intent:Intent|'save', title:string, edit=false,
    start?:(slides:Slide[])=>string|undefined) {
    if (!enabled || busy) return false
    wait(true)
    fail('')
    inform('')
    try {
      const op = await prepare()
      if (!await command(op,edit,start)) {
        fail(uiText("Проверьте состояние плана и повторите."))
        return false
      }
      if (intent === 'open') { close(); return true }
      if (creating) {
        create(false)
        reset('songs',title)
      }
      const number = intent === 'next' ? selected+2 : library.items.length+1
      inform(intent === 'save' ? uiText("Песня сохранена · ") + title : uiText('Добавлено · ') + numberSign + number + ' · ' + title)
      if (!creating) input.current?.select()
      return true
    } catch (e) { fail((e as Error).message); return false }
    finally { wait(false) }
  }
  function saveSong([song]:CatalogSong[], mode:'append'|'open'|'save', edit?:boolean|'reflow', count?:number) {
    return submit(async () => ({
      kind:'catalog_add',mode,plan_id:library.plan_id,scope:catalog.data?.scope ?? '',
      entries:await layoutEntries([prepareEntry(song,count)]),
    }),mode,song.title.trim(),!!edit)
  }
  function apply(row:Hit, intent:Intent, edit=false) {
    if (busy) return
    if (intent === 'open' && row.kind === 'file') {
      expand(!expanded)
      input.current?.focus()
      return
    }
    if (!enabled || (row.kind === 'song' && (row.song.changed || !row.song.text))) return
    void submit(() => operation(row,intent,library,catalog.data?.scope ?? ''),intent,row.title,edit,
      slides => foundSlide(slides,row,query))
  }
  function move(offset:number) {
    const next = Math.max(0,Math.min(rows.length-1,current+offset))
    if (next >= limit) show(limit+60)
    select(next)
    fail('')
    inform('')
  }
  const backdrop = useBackdrop(() => { if (!busy) close() })
  return <><dialog ref={dialog} {...backdrop} className="quick-find" aria-label={uiText("Общий поиск")} data-expanded={expanded}
    style={geometry.frame}
    onCancel={e => { e.preventDefault(); dismiss() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); dismiss(); return }
      if (busy || e.nativeEvent.isComposing) return
      if (e.ctrlKey && e.code === 'KeyF') { e.preventDefault(); input.current?.select(); return }
      if (e.target !== input.current) return
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (!expanded) move(e.key === 'ArrowDown' ? 1 : -1)
      }
      if (e.key === 'Enter') {
        e.preventDefault()
        if (hit && !e.repeat) void apply(hit,'open')
      }
    }}>
    <header>
      <Search size={20}/>
      <input ref={input} type="search" placeholder={hints[scope]} aria-label={uiText("Запрос")} readOnly={busy}
        value={query} maxLength={180} autoComplete="off" role="combobox" aria-expanded={!expanded}
        aria-controls="find-results" aria-activedescendant={hit && !expanded ? 'find-'+current : undefined}
        onChange={e => reset(scope,e.currentTarget.value)}/>
      {geometry.toggle}
      <button type="button" className="find-escape" aria-label={expanded ? uiText("Вернуться к результатам") : uiText("Закрыть поиск")}
        title={expanded ? uiText("К списку") : uiText("Закрыть поиск")} disabled={busy} onClick={dismiss}>Esc</button>
    </header>
    <nav aria-label={uiText("Область поиска")}>
      {scopes.map(key => <button key={key} type="button" disabled={busy} aria-pressed={scope === key}
        onClick={() => changeScope(key)}>{labels[key]}</button>)}
      {scope === 'songs' && <button type="button" className="button find-new-song" disabled={!enabled || busy}
        onClick={() => { fail(''); inform(''); create(true) }}><Plus size={16}/>{uiText("Новая песня")}</button>}
    </nav>
    <div className="find-content" style={{gridTemplateColumns:geometry.columns}}>
      <div className="find-list" hidden={expanded}>
        {problem && <div className="find-note" role="alert">{uiText("Не удалось обновить список.")}
          {scope !== 'songs' && <button className="button" onClick={source.retry}>{uiText("Повторить")}</button>}</div>}
        {query.trim() && (reference || (!loading && !rows.length && !problem)) &&
          <button type="button" className="button find-bible" disabled={busy} onClick={() => searchBible(query.trim())}>
            {uiText("Искать в Библии «")}{query.trim()}{closingQuote}
          </button>}
        <div id="find-results" role="listbox" aria-label={labels[scope]}
          onScroll={e => {
            const el = e.currentTarget
            if (el.scrollHeight-el.scrollTop-el.clientHeight < 100 && limit < rows.length) show(limit+60)
          }}>
          {rows.slice(0,limit).map((row,i) => <button type="button" role="option" id={'find-'+i} key={row.id}
            aria-selected={i === current} title={row.title} tabIndex={-1} disabled={busy}
            onClick={() => { select(i); fail(''); inform(''); input.current?.focus() }}
            onDoubleClick={() => void apply(row,'open')}>
            <span><Highlight text={row.title} query={query}/></span><small>{row.origin}</small>
            <span><Highlight text={row.info} query={row.kind==='song' ? row.term || query : query}/></span>
          </button>)}
        </div>
        {!rows.length && !problem && <p className="find-note">{loading ? uiText("Загрузка…") :
          scope === 'songs' ? (query ? uiText("Совпадений нет.") : uiText("Здесь пока нет песен.")) + uiText(" Нажмите «Новая песня», чтобы вставить текст.") :
          query ? uiText("Совпадений нет. Измените запрос или раздел.") : uiText("Здесь пока нет материалов.")}</p>}
      </div>
      {geometry.divider}
      {hit && <Preview key={hit.id} hit={hit} query={query}/>}
    </div>
    <footer>
      <div className="find-status" role="status" data-error={!!failure || !connected}>
        {!connected ? uiText("Нет связи с пультом") : failure ? error || failure : warning || notice ||
          (hit?.kind === 'plan' ? uiText("Плейлисты · ") + rows.length : plan?.title)}
      </div>
      {hit?.kind === 'song' && <button className="button" disabled={blocked}
        onClick={() => apply(hit,'open',true)}>{uiText("Редактировать")}</button>}
      {hit && hit.kind !== 'plan' && <>
        {selected >= 0 && <button className="button" disabled={blocked} onClick={() => void apply(hit,'next')}
          title={uiText('Вставить после ') + numberSign + (selected+1)}>{uiText("Добавить следующим")}</button>}
        <button className="button" disabled={blocked} onClick={() => void apply(hit,'append')}>{uiText("В конец плана")}</button>
      </>}
      {hit && <button className="button find-open" disabled={hit.kind === 'file' ? busy : blocked}
        onClick={() => void apply(hit,'open')}>{hit.kind === 'file' ? expanded ? uiText("К списку") : uiText("Просмотр") : uiText("Открыть")} <kbd>↵</kbd></button>}
    </footer>
    {geometry.edges}
  </dialog>
  {creating && <CatalogDialog detail={{kind:'new',query}} plan={plan?.title ?? ''} enabled={enabled && !busy}
    saving={busy} error={!connected ? uiText("Нет связи с пультом") : failure && (error || failure)}
    onClose={() => { create(false); fail('') }} apply={saveSong}/>}
  </>
}
