import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { confirmRemoval } from '../transport/usage'
import { useProtected } from '../presentation/serviceGuard'
import { useEffect, useState } from 'react'
import { ChevronDown, Layers, LayoutGrid, List, Pencil, Plus, X } from 'lucide-react'
import type { Command, State } from '../protocol'
import { uniqueName } from '../stage/layout'
import { PropCanvas } from './PropCanvas'
import { PropStudio } from './PropStudio'
import { PropMenu } from './PropMenu'
import { qrCollection } from './types'
import type { Popup } from './PropMenu'
import type { ActiveProp, Prop, PropOperation } from './types'
import './panel.css'

type Props = { state: State; enabled: boolean; command: (op: Command) => Promise<boolean>; error: string }
type Draft = { item: Prop; previous?: Prop }

function Remaining({ cue }: { cue: ActiveProp }) {
  const [now, tick] = useState(showNow)
  useEffect(() => {
    if (!cue.ends_ms) return
    const id = setInterval(() => tick(showNow()),250)
    return () => clearInterval(id)
  }, [cue.ends_ms])
  const seconds = Math.max(0,Math.ceil((cue.paused_ms ?? ((cue.ends_ms ?? now)-now))/1000))
  return <span className="prop-time">{cue.paused_ms != null && 'Ⅱ '}{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span>
}

export function PropPanel({state,enabled,command,error}: Props) {
  const locked = useProtected()
  const [group, choose] = useState('')
  const [selected, select] = useState('')
  const [table, mode] = useState(false)
  const [popup, menu] = useState<Popup>()
  const [draft, edit] = useState<Draft>()
  const [copied, copy] = useState<{item: Prop; cutFrom?: string}>()
  const groups = state.prop_collections?.filter(c => c.id !== qrCollection) ?? []
  const current = groups.find(c => c.id === group) ?? groups[0]
  if (!current) return <p>{uiText("Для оверлеев обновите сервер «Эфира».")}</p>
  const library = state.props ?? []
  const items = library.filter(p => p.collections.includes(current.id))
  const active = state.program.layers?.props ?? []
  const chosen = items.find(p => p.id === selected) ?? items[0]
  const send = (operation: PropOperation) => command({action:'prop_edit',operation})
  function create() {
    edit({item:{id:crypto.randomUUID(), name:uniqueName(library,uiText("Оверлей")), targets:['audience','obs'],
      collections:[current.id], blocks:[], transition:'cut', duration_ms:300, seconds:0}})
  }
  function open(item: Prop) { edit({item,previous:item}); menu(undefined) }
  async function duplicate(item: Prop) {
    const prop = {...item, id:crypto.randomUUID(), collections:[current.id],
      name:uniqueName(library,item.name.slice(0,68)+uiText(" · копия"))}
    if (await send({kind:'save',prop})) select(prop.id)
  }
  async function clipboard(action: string, item?: Prop) {
    if (!enabled) return
    if (action === 'KeyV' && copied) {
      if (!copied.cutFrom) return duplicate(copied.item)
      const previous = library.find(p => p.id === copied.item.id)
      if (!previous?.collections.includes(copied.cutFrom)) { copy(undefined); return }
      const collections = previous.collections.filter(id => id !== copied.cutFrom && id !== current.id)
      if (await send({kind:'save',previous,prop:{...previous,collections:[...collections,current.id]}})) {
        select(previous.id)
        copy(undefined)
      }
    }
    if (!item) return
    if (action === 'KeyD') await duplicate(item)
    if (action === 'KeyX' || action === 'KeyC') copy({item,cutFrom:action === 'KeyX' ? current.id : undefined})
    if (action === 'Delete' && !locked && !active.some(c => c.prop.id === item.id)
      && await confirmRemoval(uiText("Удалить оверлей «")+item.name+uiText("» из всех коллекций?"), 'prop', item.id)) await send({kind:'delete',id:item.id})
  }
  return <div className="prop-panel" onKeyDown={e => {
    if (draft || popup) return
    if ((e.ctrlKey || e.metaKey) && ['KeyC','KeyV','KeyD','KeyX'].includes(e.code) || e.key === 'Delete') {
      e.stopPropagation()
      e.preventDefault()
      if (!e.repeat) void clipboard(e.code,chosen)
    } else if (e.key === 'F2' && chosen) { e.stopPropagation(); open(chosen) }
  }}>
    <div className="prop-bar">
      <button title={uiText("Коллекции оверлеев")} onClick={e => {
        const r = e.currentTarget.getBoundingClientRect()
        menu({x:r.left,y:r.bottom,group:true})
      }}><span>{current.name}</span><ChevronDown/></button>
      {active.length > 0 && <button title={uiText("Снять все оверлеи")} disabled={!enabled}
        onClick={() => void command({action:'show_prop',asset_id:null})}><X/></button>}
      {!!items.length && <>
        <button title={table ? uiText("Плитки") : uiText("Список")} onClick={() => mode(!table)}>{table ? <LayoutGrid/> : <List/>}</button>
        <button aria-pressed={current.single} title={current.single ? uiText("Показывать несколько") : uiText("Только один оверлей")}
          disabled={!enabled} onClick={() => void send({kind:'collection',collection:{...current,single:!current.single}})}><Layers/></button>
        <button title={uiText("Править оверлей")} disabled={!chosen} onClick={() => open(chosen)}><Pencil/></button>
        <button title={uiText("Добавить оверлей")} disabled={!enabled} onClick={create}><Plus/></button>
      </>}
    </div>
    <div className="prop-library" data-table={table} tabIndex={0} onContextMenu={e => {
      e.preventDefault()
      menu({x:e.clientX, y:e.clientY})
    }}>
      {!items.length && <button className="prop-empty" disabled={!enabled} onClick={create}><Plus/>{uiText("Добавить оверлей")}</button>}
      {items.map(item => {
        const cue = active.find(c => c.prop.id === item.id)
        const targets = item.targets.map(t => t === 'obs' ? 'OBS' : uiText("Зал")).join(' + ')
        const action = cue ? uiText("Снять") : item.blocks.length ? uiText("Показать") : uiText("Править")
        return <button className="prop-tile" key={item.id} aria-pressed={!!cue} disabled={!enabled}
          data-selected={item.id === selected} data-cut={item.id === copied?.item.id && !!copied.cutFrom}
          title={action+' · '+item.name+' · '+targets} aria-label={action+' · '+item.name}
          onContextMenu={e => {
            e.preventDefault(); e.stopPropagation(); e.currentTarget.focus()
            select(item.id); menu({x:e.clientX,y:e.clientY,item})
          }}
          onKeyDown={e => {
            if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
              e.preventDefault()
              const r = e.currentTarget.getBoundingClientRect()
              menu({x:r.left,y:r.bottom,item})
            }
          }}
          onFocus={() => select(item.id)}
          onClick={event => {
            if (event.detail > 1) return
            select(item.id)
            if (cue) void send({kind:'hide',id:item.id})
            else if (item.blocks.length) void send({kind:'show',id:item.id,collection:current.id})
            else open(item)
          }}>
          <div className="prop-thumb" aria-hidden="true">
            <PropCanvas item={cue?.prop ?? item}/>
            {!!cue?.prop.seconds && <Remaining cue={cue}/>}
          </div>
          <span>{item.name}</span>
          {table && <small>{targets}</small>}
        </button>
      })}
    </div>
    {popup && <PropMenu popup={popup} groups={groups} current={current} choose={choose}
      cue={active.find(c => c.prop.id === popup.item?.id)} send={send} enabled={enabled} error={error}
      close={() => menu(undefined)} edit={() => popup.item && open(popup.item)}
      canPaste={!!copied} clipboard={action => void clipboard(action,popup.item)}/>}
    {draft && <PropStudio initial={draft.item} close={() => edit(undefined)} enabled={enabled} error={error}
      save={async prop => {
        if (await send({kind:'save',prop,previous:draft.previous})) { select(prop.id); edit(undefined) }
      }}/>}
  </div>
}
