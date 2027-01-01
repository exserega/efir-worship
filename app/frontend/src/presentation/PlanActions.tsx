import { uiText } from '../i18n.ts'
import { Copy, Trash2, ArrowDown, ArrowUp, ChevronDown, Ellipsis, FilePlus2, Heading, StickyNote, LibraryBig, Pencil, Plus, Search, X } from 'lucide-react'
import { protectionHint, useProtected } from './serviceGuard'
import { useId, useRef, useLayoutEffect, useState, type ReactNode } from 'react'
import type { LibraryOperation, LibraryView } from './libraryProtocol'

interface ListProps {
  add?: boolean
  disabled?: boolean
  children: ReactNode
  custom?: string
  heading?: string
}

export function ActionList({ add, disabled, children, custom, heading }: ListProps) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const actions = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const label = custom ?? (add ? uiText("Добавить материал") : uiText("Действия с плейлистом"))

  function close() {
    actions.current?.hidePopover()
    trigger.current?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    if (!open) return
    const button = trigger.current!
    const box = actions.current!
    const rail = button.closest('.catalog-rail')!
    function position() {
      const rect = button.getBoundingClientRect()
      const edge = rail.getBoundingClientRect().right
      const left = Math.min(edge, innerWidth - box.offsetWidth - 4)
      const bottom = innerHeight - box.offsetHeight - 4
      const top = left < edge ? bottom : rect.bottom <= bottom ? rect.bottom : rect.top - box.offsetHeight
      box.style.left = Math.max(4, left) + 'px'
      box.style.top = Math.max(4, top) + 'px'
    }
    position()
    box.querySelector<HTMLButtonElement>('button:enabled')?.focus({ preventScroll: true })
    const observer = new ResizeObserver(position)
    observer.observe(rail)
    observer.observe(box)
    window.addEventListener('resize', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
    }
  }, [open])

  const control = <button type="button" className={heading ? 'rail-heading-button' : 'icon-button'}
    ref={trigger} aria-label={label} title={label} aria-expanded={open}
    disabled={disabled} popoverTarget={id}>
    {heading ? <>{heading}<ChevronDown size={13}/></> : add ? <Plus size={18}/> : <Ellipsis size={16}/>}
  </button>
  return <>
    {heading ? <h2>{control}</h2> : control}
    <div id={id} ref={actions} popover="auto" className="slide-context-menu plan-actions"
      role="group" aria-label={label} data-open={open} onToggle={event => setOpen(event.newState === 'open')}
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget) && event.relatedTarget !== trigger.current) {
          event.currentTarget.hidePopover()
        }
      }}
      onClickCapture={event => {
        if ((event.target as Element).closest('button:enabled')) close()
      }}
      onKeyDown={event => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.preventDefault()
          close()
        }
        const column = (event.target as HTMLElement).closest('.create-column')
        const group = column ?? event.currentTarget
        const choices = Array.from(group.querySelectorAll<HTMLButtonElement>('button:enabled'))
        const current = choices.indexOf(document.activeElement as HTMLButtonElement)
        if (column && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
          event.preventDefault()
          const next = event.key === 'ArrowRight' ? column.nextElementSibling : column.previousElementSibling
          next?.querySelectorAll<HTMLButtonElement>('button:enabled')[current]?.focus()
          return
        }
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
        event.preventDefault()
        choices[(current + (event.key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length]?.focus()
      }}>
      {children}
    </div>
  </>
}

interface Props {
  library: LibraryView
  enabled: boolean
  activeTitle?: string
  onFork?: () => void
  onView: () => void
  onFilter: () => void
  classic: boolean
  create: () => void
  browse: () => void
  extra:(kind:'section'|'note')=>void
  rename: () => void
  manage: (index:1|2, origin:HTMLElement) => void
  command: (operation: LibraryOperation) => Promise<boolean>
}

export function PlanActions({ library, enabled, activeTitle, create, browse, extra, rename, manage, command, onFork, onView, onFilter, classic }: Props) {
  const locked = useProtected()
  const { plan_id, item_id, items } = library
  const position = items.findIndex(item => item.id === item_id)
  return <>
    <ActionList disabled={!enabled}>
      <button type="button" disabled={!enabled} onClick={rename}><Pencil size={15}/>{uiText("Переименовать плейлист")}</button>
      {!!items.length && <button type="button" onClick={onFilter}><Search size={15}/>{uiText("Найти в плане")}</button>}
      <button type="button" onClick={e => manage(1,e.currentTarget)}><Copy size={15}/>{uiText("Дублировать план…")}</button>
      <button type="button" disabled={locked} title={locked ? protectionHint : undefined} onClick={e => manage(2,e.currentTarget)}><Trash2 size={15}/>{uiText("Удалить план…")}</button>
      {item_id && activeTitle && position >= 0 && <>
        <div className="plan-action-title" title={activeTitle}>{activeTitle}</div>
        {onFork && <button type="button" onClick={onFork}><FilePlus2 size={15}/>{uiText("Версия для службы…")}</button>}
        {([-1, 1] as const).map(direction => {
          const Icon = direction < 0 ? ArrowUp : ArrowDown
          return <button key={direction} type="button" disabled={!enabled || !items[position + direction]}
            onClick={() => void command({ kind: 'move_plan_item', plan_id, item_id, direction })}>
            <Icon size={15}/>{direction < 0 ? uiText("Поднять материал") : uiText("Опустить материал")}
          </button>
        })}
        <button type="button" disabled={!enabled || locked} title={locked ? protectionHint : undefined} onClick={() => void command({ kind: 'remove_plan_item', plan_id, item_id })}>
          <X size={15}/>{uiText("Убрать из плейлиста")}
        </button>
      </>}
      <button type="button" onClick={onView}><LibraryBig size={15}/>{classic ? uiText("Песни и сет-листы") : uiText("Классическая панель")}</button>
    </ActionList>
    <ActionList add disabled={!enabled}>
      <button type="button" disabled={!enabled} onClick={create}><FilePlus2 size={15}/>{uiText("Создать презентацию")}</button>
      <button type="button" disabled={!enabled} onClick={browse}><LibraryBig size={15}/>{uiText("Из библиотеки")}</button>
      <button type="button" onClick={() => extra('section')}><Heading size={15}/>{uiText("Раздел")}</button>
      <button type="button" onClick={() => extra('note')}><StickyNote size={15}/>{uiText("Заметка оператора")}</button>
    </ActionList>
  </>
}
