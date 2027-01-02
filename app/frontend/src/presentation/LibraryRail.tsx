import { countLabel, uiText } from '../i18n.ts'
import {
  ChevronDown, ChevronUp, Files, Folder, LibraryBig, ListOrdered,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useLibraryVisibility } from '../settings/libraryVisibility'
import { useCatalog, hasCatalog } from '../transport/catalog'
import { SongCatalog, type Source } from './catalog/SongCatalog'
import type { LibraryCommand, LibraryView, PlanExtra } from './libraryProtocol'
import { PaneSplit } from './PaneSplit'
import { useRowMenu } from './rail/RowMenu'
import { folderActions, planActions } from './rail/actions'
import { TrashButton } from './rail/TrashDialog'
import { CareButton } from './care/SongCare.tsx'
import { ActionList, PlanActions } from './PlanActions'
import { PlanRows } from './rail/PlanRows'
import { PlanTree } from './rail/PlanTree'
import { InlineName, type Draft } from './rail/InlineName'
import { MaterialFiles } from './rail/MaterialFiles'
import { LocalFilter } from './rail/LocalFilter'
import './rail/plan.css'

export type RailTab = 'plans' | 'library'

interface Props {
  library: LibraryView | null | undefined
  tab: RailTab
  enabled: boolean
  collapsed: boolean
  onTab: (tab: RailTab) => void
  onCollapse: (collapsed: boolean) => void
  onCommand: LibraryCommand
  error: string
  canFork: boolean
  liveItemId?: string|null
}

export function LibraryRail({ library, tab, enabled, collapsed, onTab, onCollapse,
  onCommand, error, canFork, liveItemId }: Props) {
  const menu = useRowMenu(enabled,error,onCommand)
  const [classic,setClassic] = useState(() => {
    try { return localStorage.getItem('efir-catalog-view') === 'catalog-classic' } catch { return false }
  })
  const [source,setSource] = useState<Source>('materials')
  const catalog = useCatalog(library?.catalog_version)
  const available = hasCatalog(catalog.data)
  useEffect(() => {
    if (!available && source === 'lists') setSource('materials')
  }, [available,source])
  const [draft,edit] = useState<Draft>()
  const [folded,fold] = useState(false)
  const [query,setFilter] = useState<string>()
  const filter = query ?? ''
  const [folder,setFolder] = useState('all')
  const plan = library?.plans.find(item => item.id === library.plan_id)
  const files = new Map(library?.presentations.map(item => [item.id,item]))
  const selected = library?.presentation_id ? files.get(library.presentation_id) : undefined
  const active = library?.items.find(item => item.id === library.item_id)
  const folders = library?.folders ?? []
  const selectedFolder = folders.find(item => item.id === folder)
  const browsing = tab === 'library'
  const pinned = useLibraryVisibility()
  const wasPinned = useRef(pinned)
  const showLibrary = pinned || browsing || draft?.slot === 'folder' || folders.some(f => f.id === draft?.slot)
  const paneName = !showLibrary && (classic || source === 'materials') ? uiText("плейлисты") : uiText("библиотеку")
  useEffect(() => {
    if (wasPinned.current && !pinned && browsing && !draft) onTab('plans')
    wasPinned.current = pinned
  }, [pinned, browsing, draft, onTab])
  useEffect(() => {
    if (library && folder !== 'all' && folder !== 'none' && !selectedFolder) {
      setFolder('all')
      if (browsing) onTab('plans')
    }
  }, [library,folder,selectedFolder])
  useEffect(() => setFilter(undefined), [plan?.id])
  function switchTab(next:RailTab, pane:Source=source) {
    edit(undefined)
    setSource(next === 'library' ? 'materials' : pane)
    onCollapse(false)
    onTab(next)
    fold(false)
  }
  function chooseView(value:boolean, pane:Source='songs') {
    try { localStorage.setItem('efir-catalog-view',value ? 'catalog-classic' : 'catalog-songs') }
    catch { /* В этом окне выбор действует до перезагрузки. */ }
    setClassic(value)
    switchTab('plans',pane)
  }
  function create(action:string) {
    if (action === 'new-song' || action === 'from-list') {
      chooseView(false,action === 'new-song' ? 'songs' : 'lists')
      if (action === 'new-song') requestAnimationFrame(() => document.getElementById('catalog-new-song')?.click())
      return
    }
    if (action === 'new-presentation') {
      switchTab('library')
      edit({slot:'file',label:uiText("Название презентации"),save:title =>
        onCommand({kind:'create_presentation',title,add_to_plan:false,folder_id:selectedFolder?.id})})
      return
    }
    switchTab(action === 'new-folder' && !pinned ? 'library' : 'plans','materials')
    if (action === 'new-plan') edit({slot:'plan',label:uiText("Название плана"),save:title => onCommand({kind:'create_plan',title})})
    if (action === 'new-folder') edit({slot:'folder',label:uiText("Название папки"),save:title => onCommand({kind:'create_folder',title})})
    if (action === 'new-plan-folder') edit({slot:'plan-folder',label:uiText("Название папки плейлистов"),
      save:title => onCommand({kind:'create_plan_folder',title})})
  }
  useEffect(() => {
    const host = (window as Window & {chrome?:{webview?:EventTarget}}).chrome?.webview
    function handleLibraryMenu(event:Event) {
      if (document.querySelector('dialog[open]')) return
      const action = (event as MessageEvent<string>).data
      if (action === 'catalog-classic' || action === 'catalog-songs') chooseView(action === 'catalog-classic')
      if (enabled && ['new-plan','new-folder','new-presentation'].includes(action)) create(action)
    }
    host?.addEventListener('message',handleLibraryMenu)
    return () => host?.removeEventListener('message',handleLibraryMenu)
  })
  function form(slot:string) {
    return draft?.slot === slot ? <InlineName key={slot} draft={draft} enabled={enabled} error={error}
      close={() => edit(undefined)}/> : null
  }
  function selectPlan(id:string) {
    switchTab('plans')
    if (plan?.id !== id) void onCommand({kind:'select_plan',plan_id:id})
  }
  function extra(kind:PlanExtra['kind'],replace?:string,existing?:PlanExtra) {
    if (!plan) return
    edit({slot:'position',label:kind === 'note' ? uiText("Заметка оператора") : uiText("Название раздела"),
      initial:existing?.title,limit:kind === 'note' ? 500 : 100,color:kind === 'section' ? existing?.color ?? '#31546b' : undefined,
      save:(title,color) => onCommand({kind:'add_extra',plan_id:plan.id,replace,extra:{kind,title,color}})})
  }
  const matched = library?.items.filter(item => (item.extra?.title ?? files.get(item.presentation_id)?.title ?? '')
    .toLowerCase().includes(filter.trim().toLowerCase())).length
  const tools = {enabled,error,command:onCommand}
  return <aside className="rail catalog-rail" id="presentation-library" aria-label={uiText("Навигация по материалам")}>
    <button type="button" className="catalog-fold" aria-expanded={!collapsed} aria-controls="catalog-content"
      onClick={() => onCollapse(!collapsed)}><ListOrdered size={17}/>{uiText(" Материалы ")}<ChevronDown size={16}/></button>
    {menu.menu}
    <div id="catalog-content" className="catalog-content" data-collapsed={collapsed} data-folded={folded}>
      {library && plan && <PaneSplit key={String(classic)}
        id={classic ? 'service-navigation' : 'song-navigation'} label={uiText("Высота библиотеки и плейлистов")}
        fitFirst={classic && !browsing} defaultSize={Math.min(405,Math.round(innerHeight * (classic ? .38 : .34)))}
        minFirst={browsing ? 195 : classic ? 100 : 155} minRest={145}
        first={<SongCatalog catalog={catalog} classic={classic} source={source} select={next => switchTab('plans',next)}
          library={library} {...tools}>
          <div className="service-navigation" data-browsing={browsing}>
            <div className="catalog-heading rail-create">
              <ActionList add disabled={!enabled} custom={showLibrary ? uiText("Создать в библиотеке или плане") : uiText("Создать плейлист или папку")}>
                {showLibrary && <div className="create-column" role="group" aria-label={uiText("Библиотека")}>
                  <div className="create-label">{uiText("Библиотека")}</div>
                  <button type="button" onClick={() => create('new-presentation')}>{uiText("Презентация")}</button>
                  <button type="button" onClick={() => create('new-song')}>{uiText("Песня")}</button>
                  <button type="button" aria-label={uiText("Папка библиотеки")} onClick={() => create('new-folder')}>{uiText("Папка")}</button>
                </div>}
                <div className={showLibrary ? 'create-column' : undefined} role="group" aria-label={uiText("Плейлисты")}>
                  {showLibrary && <div className="create-label">{uiText("Плейлисты")}</div>}
                  <button type="button" onClick={() => create('new-plan')}>{uiText("Новый плейлист")}</button>
                  {available && <button type="button" onClick={() => create('from-list')}>{uiText("Из сет-листа…")}</button>}
                  <button type="button" aria-label={uiText("Папка плейлистов")} onClick={() => create('new-plan-folder')}>
                    {showLibrary ? uiText("Папка") : uiText("Папка плейлистов")}</button>
                </div>
              </ActionList>
              <button className="icon-button" aria-label={uiText("Свернуть ")+paneName} title={uiText("Свернуть ")+paneName}
                onClick={() => {edit(undefined); fold(true)}}><ChevronUp size={16}/></button>
            </div>
            {showLibrary && <section className="catalog-group" aria-label={uiText("Папки презентаций")}>
              <div className="catalog-heading">
                <ActionList heading={uiText("Библиотека")} custom={uiText("Библиотека · Просмотр и корзина")}>
                  <button type="button" onClick={() => {switchTab('library'); setFolder('all')}}>
                    <LibraryBig size={15}/>{uiText("Все презентации")}</button>
                  {!!folders.length && <button type="button" onClick={() => {switchTab('library'); setFolder('none')}}>
                    <Files size={15}/>{uiText("Без папки")}</button>}
                  <hr/>
                  <CareButton {...tools}/>
                  <TrashButton {...tools}/>
                </ActionList>
              </div>
              {form('folder')}
              {(folders.length ? folders : [{id:'all',title:uiText("Все презентации")}]).map(item => {
                const row = 'count' in item ? menu.row(item.title,() => folderActions(item,onCommand)) : undefined
                return <div key={item.id}>{form(item.id) ?? <button type="button" className="catalog-row"
                  {...row} aria-pressed={browsing && folder === item.id} title={item.title}
                  onKeyDown={e => {
                    if (row && enabled && e.key === 'F2') {
                      e.preventDefault()
                      e.stopPropagation()
                      edit({slot:item.id,label:uiText("Название папки"),initial:item.title,
                        save:title => onCommand({kind:'rename_folder',id:item.id,title})})
                    } else row?.onKeyDown(e)
                  }}
                  onClick={() => {switchTab('library'); setFolder(item.id)}}>
                  <Folder className="library-mark" size={16}/><span>{item.title}</span></button>}</div>
              })}
            </section>}
            {!browsing && <PlanTree library={library} {...tools} menu={menu} select={selectPlan} edit={edit} form={form}/>}
          </div>
          {browsing && <MaterialFiles key={folder} library={library} {...tools} menu={menu} folder={folder}
            create={() => create('new-presentation')} close={() => switchTab('plans')}>{form('file')}</MaterialFiles>}
        </SongCatalog>}
        rest={<section className="catalog-group catalog-plan-items" aria-label={uiText("Материалы плана")}>
          <div className="catalog-heading">
            {(folded || !classic || browsing) && <div className="plan-picker"><select {...menu.row(plan.title,() => planActions(plan,onCommand))}
              className="song-plan-select" title={plan.title} aria-label={uiText("Текущий план")} value={plan.id}
              disabled={!enabled} onChange={e => {
                const plan_id = e.target.value
                if (!plan_id) edit({slot:'position',label:uiText("Название плана"),save:title => onCommand({kind:'create_plan',title})})
                else if (plan.id !== plan_id) void onCommand({kind:'select_plan',plan_id})
              }}>
              {library.plans.filter(p => !p.archived || p.id === plan.id).map(p =>
                <option key={p.id} value={p.id}>{p.title} · {p.count}</option>)}
              <option value="">{uiText("Создать план…")}</option>
            </select><ChevronDown size={14} aria-hidden="true"/></div>}
            <h2 hidden={!classic || folded || browsing} title={plan.title} aria-label={plan.title+uiText(", материалов ")+library.items.length}>
              {filter.trim() ? matched+uiText(" из ") : ''}{countLabel(library.items.length, uiText('элем.', 'one'), uiText('элем.'))}
            </h2>
            <PlanActions key={plan.id} manage={(index,origin) => menu.prompt(plan.title,planActions(plan,onCommand)[index],origin)}
              onFilter={() => {
                if (query === undefined) setFilter('')
                else document.querySelector<HTMLInputElement>('.catalog-plan-items .rail-filter input')?.select()
              }}
              library={library} enabled={enabled} command={onCommand} classic={classic} onView={() => chooseView(!classic)}
              onFork={canFork && active && selected ? () => edit({slot:'position',label:uiText("Название версии для службы"),
                initial:(selected.title.slice(0,87)+' · '+plan.title).slice(0,100),
                save:title => onCommand({kind:'fork_song',item_id:active.id,presentation_id:selected.id,title},true)}) : undefined}
              activeTitle={active?.extra?.title ?? selected?.title} extra={extra}
              create={() => edit({slot:'position',label:uiText("Название презентации"),
                save:title => onCommand({kind:'create_presentation',title,add_to_plan:true})})}
              browse={() => {setFolder('all'); switchTab('library')}}
              rename={() => edit({slot:'position',label:uiText("Название плейлиста"),initial:plan.title,
                save:title => onCommand({kind:'rename_plan',plan_id:plan.id,title})})}/>
            {!folded && !classic && source !== 'materials' && <button className="icon-button" aria-label={uiText("Свернуть библиотеку")}
              title={uiText("Свернуть библиотеку")} onClick={() => fold(true)}><ChevronUp size={16}/></button>}
            {folded && <button className="icon-button" aria-label={uiText("Развернуть ")+paneName}
              title={uiText("Развернуть ")+paneName} onClick={() => fold(false)}><ChevronDown size={16}/></button>}
          </div>
          {form('position')}
          <PlanRows key={plan.id} library={library} {...tools} menu={menu} filter={filter}
            liveItemId={liveItemId} collapse={() => onCollapse(true)} rename={(id,value) => extra(value.kind,id,value)}/>
          {query !== undefined && <LocalFilter label={uiText("Фильтр материалов плана")} value={query} change={setFilter}
            returnTo=".catalog-plan-items .catalog-heading > button[popoverTarget]"/>}
        </section>}/>}
    </div>
  </aside>
}
