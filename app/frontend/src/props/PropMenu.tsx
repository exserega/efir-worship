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
type Page = 'root'|'add'|'move'|'transition'|'seconds'|'rename'|'new'|'groupName'

export function PropMenu({popup,groups,current,cue,close,edit,enabled,send,choose,clipboard,canPaste,error}: Props) {
  const locked = useProtected()
  const ref = useRef<HTMLDialogElement>(null)
  const [page, go] = useState<Page>('root')
  const item = popup.item
  const [name, setName] = useState(item?.name ?? current.name)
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
  return <dialog className="prop-menu" aria-label="Действия с оверлеями" ref={ref} tabIndex={-1}
    onCancel={close} onKeyDown={e => e.stopPropagation()} onClick={e => {
      const r = e.currentTarget.getBoundingClientRect()
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
    }}>
    {page !== 'root' && <button className="prop-back" onClick={() => go('root')}><ChevronLeft/>Назад</button>}
    {page === 'root' && popup.group && <>
      {groups.map(c => <button key={c.id} onClick={() => { choose(c.id); close() }}>{c.name}{current.id === c.id && <Check/>}</button>)}
      <hr/>
      <button disabled={!enabled} onClick={() => { setName(''); go('new') }}>Новая коллекция…</button>
      <button disabled={!enabled} onClick={() => go('groupName')}>Переименовать коллекцию…</button>
      <button disabled={!enabled} onClick={() => void apply({kind:'collection',collection:{...current,single:!current.single}})}>
        Только один оверлей{current.single && <Check/>}
      </button>
      {current.id !== fallback && <button disabled={!enabled || locked} onClick={() => {
        if (confirm('Удалить коллекцию «'+current.name+'»? Оверлеи сохранятся.')) void apply({kind:'delete_collection',id:current.id})
      }}>Удалить коллекцию</button>}
    </>}
    {page === 'root' && !popup.group && <>
      {item && <>
        {submenu('Добавить в','add')}{submenu('Переместить в','move')}
        <hr/><button onClick={edit}>Правка…</button>
        {submenu('Переходы','transition')}{submenu('Автоочистка','seconds')}
        {cue?.prop.seconds ? <button disabled={!enabled} onClick={() => void apply({
          kind:cue.paused_ms == null ? 'pause' : 'resume', id:item.id})}>
          {cue.paused_ms == null ? 'Приостановить автоочистку' : 'Продолжить автоочистку'}
        </button> : null}
        <hr/>
        {action('Вырезать','KeyX','Ctrl+X')}{action('Копировать','KeyC','Ctrl+C')}
      </>}
      {action('Вставить','KeyV','Ctrl+V',!enabled || !canPaste)}
      {item && <>
        {action('Дублировать','KeyD','Ctrl+D',!enabled)}
        <button disabled={!enabled} onClick={() => go('rename')}>Переименовать</button>
        {item.collections.length > 1 && <button disabled={!enabled} onClick={() =>
          change({collections:item.collections.filter(id => id !== current.id)})}>Убрать из коллекции</button>}
        <hr/>{action(cue ? 'Сначала снимите с показа' : 'Удалить','Delete','Del',!enabled || locked || !!cue)}
      </>}
    </>}
    {item && (page === 'add' || page === 'move') && groups.map(c =>
      <button key={c.id} disabled={!enabled || c.id === current.id || (page === 'add' && item.collections.includes(c.id))}
        onClick={() => change({collections:[...item.collections.filter(id => id !== c.id && (page !== 'move' || id !== current.id)),c.id]})}>
        {c.name}{item.collections.includes(c.id) && <Check/>}
      </button>)}
    {item && page === 'transition' && Object.entries(transitions).map(([key,label]) =>
      <button key={key} disabled={!enabled} onClick={() => change({transition:key as Prop['transition']})}>
        {label}{item.transition === key && <Check/>}
      </button>)}
    {page === 'seconds' && <form onSubmit={e => { e.preventDefault(); change({seconds}) }}>
      <label>Автоочистка, сек<input type="number" min={0} max={86400} value={seconds || ''} placeholder="Вручную"
        onChange={e => setSeconds(+e.target.value)}/></label>
      <button type="submit" disabled={!enabled}>Применить</button>
      <button type="button" disabled={!enabled} onClick={() => change({seconds:0})}>Без автоочистки</button>
    </form>}
    {['new','rename','groupName'].includes(page) && <form onSubmit={async e => {
      e.preventDefault()
      if (page === 'rename') change({name:name.trim()})
      else {
        const group = page === 'new' ? {id:crypto.randomUUID(),single:false} : current
        if (await apply({kind:'collection',collection:{...group,name:name.trim()}})) choose(group.id)
      }
    }}>
      <label>{page === 'rename' ? 'Название оверлея' : 'Название коллекции'}
        <input maxLength={80} value={name} onChange={e => setName(e.target.value)}/></label>
      <button type="submit" disabled={!enabled || !name.trim()}>Сохранить</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </dialog>
}
