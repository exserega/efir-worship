import { closingQuote, uiText } from '../../i18n.ts'
import { useState, type ReactNode } from 'react'
import { LocalFilter } from './LocalFilter'
import { Check, Clapperboard, FolderInput, Plus, Search, X } from 'lucide-react'
import type { LibraryCommand, LibraryView } from '../libraryProtocol'
import { fileActions } from './actions'
import { dragEntries, useSelection } from './planDrag'
import type { useRowMenu } from './RowMenu'

type Props = {
  library:LibraryView
  command:LibraryCommand
  enabled:boolean
  folder:string
  menu:ReturnType<typeof useRowMenu>
  create:()=>void
  close:()=>void
  children:ReactNode
}

export function MaterialFiles({library,command,enabled,folder,menu,create,close,children}:Props) {
  const [query,setQuery] = useState<string>()
  const [moving,move] = useState('')
  const [saved,mark] = useState('')
  const {folders=[],plan_id} = library
  const plan = library.plans.find(p => p.id === plan_id)!
  const title = folders.find(p => p.id === folder)?.title ?? (folder === 'none' ? uiText("Без папки") : uiText("Все презентации"))
  const matches = library.presentations.filter(p => (folder === 'all' || (p.folder_id ?? 'none') === folder)
    && p.title.toLowerCase().includes(query?.trim().toLowerCase() ?? ''))
  const selection = useSelection(matches.map(p => p.id))
  const entries = (id:string) => selection.group(id).map(presentation => ({presentation}))
  return <section className="catalog-group rail-files" aria-label={uiText("Библиотека презентаций")}>
    <div className="catalog-heading">
      <h2 title={title}>{title}</h2>
      <button type="button" className="icon-button folder-filter" title={uiText("Найти в папке")} aria-label={uiText("Найти в папке")}
        aria-expanded={query !== undefined} onClick={() => setQuery(query === undefined ? '' : undefined)}>
        <Search size={15}/>
      </button>
      <button type="button" className="icon-button" disabled={!enabled} aria-label={uiText("Новая презентация в папке")} title={uiText("Новая презентация в папке")}
        onClick={create}><Plus size={17}/></button>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть папку")} title={uiText("Закрыть папку")} onClick={close}><X size={16}/></button>
    </div>
    {children}
    <div className="catalog-entries">
      {!matches.length && <p className="catalog-empty muted">{query?.trim() ? uiText("Презентации не найдены.") : uiText("Здесь пока нет презентаций.")}</p>}
      {matches.map(item => <div className="catalog-file" key={item.id}><div className="catalog-presentation">
        <button className="catalog-row" type="button" disabled={!enabled}
          {...menu.row(item.title,() => fileActions(library,item,command,menu.history))}
          aria-pressed={item.id === library.presentation_id} data-multi={selection.current.includes(item.id)}
          draggable={enabled} onDragStart={e => dragEntries(e,entries(item.id))}
          onClick={e => {
            if (!selection.toggle(e,item.id) && (item.id !== library.presentation_id || library.item_id))
              void command({kind:'open_presentation',presentation_id:item.id})
          }} title={item.title}><Clapperboard size={15}/><span>{item.title}</span><small>{item.count}</small></button>
        {folders.length > 0 && <button type="button" className="icon-button" title={uiText("Переместить в папку")} disabled={!enabled}
          aria-label={uiText("Переместить «")+item.title+uiText("» в папку")} aria-expanded={moving === item.id}
          onClick={() => move(moving === item.id ? '' : item.id)}><FolderInput size={15}/></button>}
        <button type="button" className="icon-button" title={uiText("Добавить в план «")+plan.title+closingQuote}
          aria-label={uiText("Добавить в план «")+item.title+closingQuote} disabled={!enabled} onClick={async () => {
            if (await command({kind:'catalog_add',mode:'append',scope:'',entries:entries(item.id),plan_id})) {
              mark(item.id)
              selection.clear()
            }
          }}>{saved === item.id ? <Check size={16}/> : <Plus size={17}/>}</button>
      </div>{moving === item.id && <select className="catalog-move" aria-label={uiText("Папка презентации «")+item.title+closingQuote}
        value={item.folder_id ?? ''} disabled={!enabled} onChange={async e => {
          const folder_id = e.currentTarget.value || null
          if (await command({kind:'move_presentation',presentation_id:item.id,folder_id})) move('')
        }}><option value="">{uiText("Без папки")}</option>
        {folders.map(entry => <option key={entry.id} value={entry.id}>{entry.title}</option>)}
      </select>}</div>)}
    </div>
    {query !== undefined && <LocalFilter label={uiText("Поиск в библиотеке")} value={query} change={setQuery} returnTo=".folder-filter"/>}
  </section>
}
