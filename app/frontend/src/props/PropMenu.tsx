import { uiText } from '../i18n.ts'
import { useProtected } from '../presentation/serviceGuard'
import { useLayoutEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { fallback, transitions } from './types'
import type { ActiveProp, Collection, Prop, PropOperation } from './types'

export type Popup = { x: number; y: number; item?: Prop; group?: boolean }
type Props = {
  popup: Popup; groups: Collection[]; current: Collection; cue?: ActiveProp
  close: () => void; enabled: boolean; edit: () => void; error: string
  send: (op: PropOperation) => Promise<boolean>; choose: (id: string) => void
  clipboard: (action: string) => void; canPaste: boolean
}
export function collectionName(name:string) {
  return name === 'Коллекция по умолчанию' ? uiText("Коллекция по умолчанию") : name
}

type Page = 'root'|'add'|'move'|'transition'|'seconds'|'rename'|'new'|'groupName'

export function PropMenu({popup,groups,current,cue,close,edit,enabled,send,choose,clipboard,canPaste,error}: Props) {
  const locked = useProtected()
  const ref = useRef<HTMLDialogElement>(null)
  const [page, go] = useState<Page>('root')
  const item = popup.item
  const [name, setName] = useState(item?.name ?? collectionName(current.name))
  const [seconds, setSeconds] = useState(item?.seconds || 0)
  useLayoutEffect(() => {
    const menu = ref.current!
    if (!menu.open) menu.showModal()
    const rect = menu.getBoundingClientRect()
    menu.style.left = Math.max(5,Math.min(popup.x,innerWidth-rect.width-7))+'px'
    menu.style.top = Math.max(5,Math.min(popup.y,innerHeight-rect.height-7))+'px'
    const field = menu.querySelector('input')
    if (field) { field.focus(); field.select() }
    else menu.focus()
  }, [popup,page,error])
  async function apply(op: PropOperation) {
    if (await send(op)) { close(); return true }
    return false
  }
  function change(values: Partial<Prop>) {
    if (item) void apply({kind:'save',previous:item,prop:{...item,...values}})
  }
  function submenu(text: string, next: Page) {
    return <button onClick={() => go(next)}>{text}<ChevronRight/></button>
  }
  function action(text: string, key: string, shortcut: string, disabled = false) {
    return <button disabled={disabled} onClick={() => { close(); clipboard(key) }}>{text}<kbd>{shortcut}</kbd></button>
  }
  return <dialog className="prop-menu" aria-label={uiText("Действия с оверлеями")} ref={ref} tabIndex={-1}
    onCancel={close} onKeyDown={e => e.stopPropagation()} onClick={e => {
      const r = e.currentTarget.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
    }}>
    {page !== 'root' && <button className="prop-back" onClick={() => go('root')}><ChevronLeft/>{uiText("Назад")}</button>}
    {page === 'root' && popup.group && <>
      {groups.map(c => <button key={c.id} onClick={() => { choose(c.id); close() }}>{collectionName(c.name)}{current.id === c.id && <Check/>}</button>)}
      <hr/>
      <button disabled={!enabled} onClick={() => { setName(''); go('new') }}>{uiText("Новая коллекция…")}</button>
      <button disabled={!enabled} onClick={() => go('groupName')}>{uiText("Переименовать коллекцию…")}</button>
      <button disabled={!enabled} onClick={() => void apply({kind:'collection',collection:{...current,single:!current.single}})}>
        {uiText("Только один оверлей")}{current.single && <Check/>}
      </button>
      {current.id !== fallback && <button disabled={!enabled || locked} onClick={() => {
        if (confirm(uiText("Удалить коллекцию «")+collectionName(current.name)+uiText("»? Оверлеи сохранятся."))) void apply({kind:'delete_collection',id:current.id})
      }}>{uiText("Удалить коллекцию")}</button>}
    </>}
    {page === 'root' && !popup.group && <>
      {item && <>
        {submenu(uiText("Добавить в"),'add')}{submenu(uiText("Переместить в"),'move')}
        <hr/><button onClick={edit}>{uiText("Правка…")}</button>
        {submenu(uiText("Переходы"),'transition')}{submenu(uiText("Автоочистка"),'seconds')}
        {cue?.prop.seconds ? <button disabled={!enabled} onClick={() => void apply({
          kind:cue.paused_ms == null ? 'pause' : 'resume', id:item.id})}>
          {cue.paused_ms == null ? uiText("Приостановить автоочистку") : uiText("Продолжить автоочистку")}
        </button> : null}
        <hr/>
        {action(uiText("Вырезать"),'KeyX','Ctrl+X')}{action(uiText("Копировать"),'KeyC','Ctrl+C')}
      </>}
      {action(uiText("Вставить"),'KeyV','Ctrl+V',!enabled || !canPaste)}
      {item && <>
        {action(uiText("Дублировать"),'KeyD','Ctrl+D',!enabled)}
        <button disabled={!enabled} onClick={() => go('rename')}>{uiText("Переименовать")}</button>
        {item.collections.length > 1 && <button disabled={!enabled} onClick={() =>
          change({collections:item.collections.filter(id => id !== current.id)})}>{uiText("Убрать из коллекции")}</button>}
        <hr/>{action(cue ? uiText("Сначала снимите с показа") : uiText("Удалить"),'Delete','Del',!enabled || locked || !!cue)}
      </>}
    </>}
    {item && (page === 'add' || page === 'move') && groups.map(c =>
      <button key={c.id} disabled={!enabled || c.id === current.id || (page === 'add' && item.collections.includes(c.id))}
        onClick={() => change({collections:[...item.collections.filter(id => id !== c.id && (page !== 'move' || id !== current.id)),c.id]})}>
        {collectionName(c.name)}{item.collections.includes(c.id) && <Check/>}
      </button>)}
    {item && page === 'transition' && Object.entries(transitions).map(([key,label]) =>
      <button key={key} disabled={!enabled} onClick={() => change({transition:key as Prop['transition']})}>
        {label}{item.transition === key && <Check/>}
      </button>)}
    {page === 'seconds' && <form onSubmit={e => { e.preventDefault(); change({seconds}) }}>
      <label>{uiText("Автоочистка, сек")}<input type="number" min={0} max={86400} value={seconds || ''} placeholder={uiText("Вручную")}
        onChange={e => setSeconds(+e.target.value)}/></label>
      <button type="submit" disabled={!enabled}>{uiText("Применить")}</button>
      <button type="button" disabled={!enabled} onClick={() => change({seconds:0})}>{uiText("Без автоочистки")}</button>
    </form>}
    {['new','rename','groupName'].includes(page) && <form onSubmit={async e => {
      e.preventDefault()
      if (page === 'groupName' && name.trim() === collectionName(current.name)) { close(); return }
      if (page === 'rename') change({name:name.trim()})
      else {
        const group = page === 'new' ? {id:crypto.randomUUID(),single:false} : current
        if (await apply({kind:'collection',collection:{...group,name:name.trim()}})) choose(group.id)
      }
    }}>
      <label>{page === 'rename' ? uiText("Название оверлея") : uiText("Название коллекции")}
        <input maxLength={80} value={name} onChange={e => setName(e.target.value)}/></label>
      <button type="submit" disabled={!enabled || !name.trim()}>{uiText("Сохранить")}</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}
