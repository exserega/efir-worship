import { uiText } from '../../i18n.ts'
import { useRef, useState } from 'react'
import type { CatalogSong, Setlist } from '../../transport/catalog'
import type { LibraryCommand, LibraryView } from '../libraryProtocol'
import { layoutEntries } from './layout'
import { prepareEntry } from './search'

interface Props {
  library: LibraryView
  lists: Setlist[]
  songs: CatalogSong[]
  scope: string
  command: LibraryCommand
  enabled: boolean
}

// Сопоставляем повторы в порядке появления. Вставка перед песней не считается перестановкой.
function compare(before: string[], after: string[]) {
  const indices = new Map<string, number[]>()
  before.forEach((id,i) => {
    if (!indices.has(id)) indices.set(id,[])
    indices.get(id)!.push(i)
  })
  const matched = after.map(id => indices.get(id)?.shift())
  const kept = matched.filter((i): i is number => i !== undefined)
  return {
    added:after.length - kept.length,
    removed:before.length - kept.length,
    reordered:kept.some((i,n) => n > 0 && kept[n-1] > i),
  }
}

export function PlanChanges({library,lists,songs,scope,command,enabled}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, report] = useState('')
  const source = library.source
  const list = lists.find(item => item.id === source?.id)
  if (!source || source.scope !== scope || !list) return null
  const stable=source.items.every(i=>i.position_id && i.local) && list.items.every(i=>i.position_id)
  const identity=(i:{song:string;position_id?:string})=>stable?JSON.stringify([i.position_id,i.song]):i.song
  const diff = compare(source.items.map(identity),list.items.map(identity))
  if (!diff.added && !diff.removed && !diff.reordered) return null
  const lookup = new Map(songs.map(song => [song.id,song]))
  const current = list.items.map(item => !item.unresolved ? lookup.get(item.song) : undefined)
  const blocked = !current.length || current.some(s => !s?.text)
  const summary = [diff.added && uiText("Добавлено ") + diff.added, diff.removed && uiText("Удалено ") + diff.removed,
    diff.reordered && uiText("Изменён порядок")].filter(Boolean).join(' · ')
  async function create(update=false) {
    if (!enabled || !list || blocked) return
    try {
      const entries = await layoutEntries(current.map(song => prepareEntry(song!)))
      const ok = await command({kind:'catalog_add',mode:'append',scope,entries,plan_id:library.plan_id,
        ...(update?{update_setlist:true}:{new_plan:list.title.slice(0,87) + uiText(" · обновлено")}),
        expected_positions:stable?list.items.map(i=>i.position_id!):undefined,setlist_id:list.id})
      if (!ok) report(uiText("Не удалось создать план. Проверьте связь и состав сет-листа."))
    } catch (e) { report((e as Error).message) }
  }
  return <>
    <button type="button" className="button" onClick={() => { report(''); dialog.current?.showModal() }}>
      {uiText("Сет-лист изменился · Сравнить")}
    </button>
    <dialog ref={dialog} className="song-reader" aria-label={uiText("Изменения сет-листа")} onKeyDown={e => e.stopPropagation()}>
      <div className="song-reader-body">
        <header><h2>{list.title}</h2>
          <button type="button" className="button" onClick={() => dialog.current?.close()}>{uiText("Закрыть")}</button></header>
        <strong>{summary}</strong>
        <div className="setlist-compare">
          <div>{uiText("При создании плана")}<ol>{source.items.map((s,i) => <li key={i}>{s.title}</li>)}</ol></div>
          <div>{uiText("Сейчас в Agape")}<ol>{current.map((s,i) => <li key={i}>{s?.title || uiText("Недоступно")}</li>)}</ol></div>
        </div>
        <small>{blocked ? uiText("Для нового плана нужен полный список доступных песен.") :
          uiText("Откроется отдельный план из Agape. Текущий план со всеми местными правками сохранится.")}</small>
        {error && <p role="alert">{error}</p>}
        {stable && <small>{uiText("При обновлении текущего плана сохранится резервная копия. Местные материалы останутся на своих местах.")}</small>}
        <footer>{stable && <button className="button" disabled={!enabled || blocked} onClick={()=>create(true)}>{uiText("Обновить текущий план")}</button>}
          <button type="button" className="button song-primary" disabled={!enabled || blocked}
          onClick={()=>create()}>{uiText("Создать отдельный план")}</button></footer>
      </div>
    </dialog>
  </>
}
