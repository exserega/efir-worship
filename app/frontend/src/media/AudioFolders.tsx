import { closingQuote, uiText } from '../i18n.ts'
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, Copy, Ellipsis, Folder, FolderPlus, ListMusic, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import type { FolderEdit } from '../transport/audioFolders'
import type { MediaPlaylist } from './types'
import './audio-folders.css'

type Props = {
  inline: boolean
  groups: MediaPlaylist[]
  current?: MediaPlaylist
  total: number
  disabled: boolean
  protectedMode: boolean
  select: (id: string) => void
  save: (edit: FolderEdit) => Promise<boolean>
}

const titles = { create: uiText("Новая папка"), rename: uiText("Переименовать папку"), duplicate: uiText("Копия папки"), delete: uiText("Удалить папку") }
type Edit = { action: keyof typeof titles; group?: MediaPlaylist }
const trackFormat = 'application/x-efir-audio-row'
const groupFormat = 'application/x-efir-audio-folder'

export function startTrackDrag(event: DragEvent, folder: string, entry: string, asset: string) {
  event.dataTransfer.setData(trackFormat, JSON.stringify({ folder, entry, asset }))
}

export function folderPaths(groups: MediaPlaylist[]) {
  const parents = new Map(groups.flatMap(g => g.children.map(c => [c.id, g.id] as const)))
  const paths = new Map<string, string>()
  const levels = new Map<string, number>()
  return groups.map(group => {
    const parent = parents.get(group.id)
    const prefix = parent ? paths.get(parent) + ' / ' : ''
    const path = prefix + group.name
    paths.set(group.id, path)
    const depth = parent ? (levels.get(parent) ?? 0) + 1 : 0
    levels.set(group.id, depth)
    return { group, path, parent, depth }
  })
}

export function AudioFolders({ inline, groups, current, total, disabled, protectedMode, select, save }: Props) {
  const id = useId()
  const toggle = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const anchor = useRef<HTMLButtonElement | null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const [active, setActive] = useState<MediaPlaylist>()
  const [edit, setEdit] = useState<Edit>()
  const [name, setName] = useState('')
  const [warning, setWarning] = useState('')
  const [hover, setHover] = useState('')
  const [opened, setOpened] = useState(false)
  const paths = folderPaths(groups)
  const selected = paths.find(p => p.group.id === active?.id)
  const siblings = paths.filter(p => p.parent === selected?.parent)
  const position = siblings.findIndex(p => p.group === active)

  useEffect(() => {
    if (!inline || disabled) return
    const row = list.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]')
    if (!row) return
    const pane = row.closest('.split-first')
    if (!pane) return
    const rect = row.getBoundingClientRect()
    const bounds = pane.getBoundingClientRect()
    if (rect.bottom > bounds.bottom || rect.top < bounds.top + 30) pane.scrollTop += rect.top - bounds.top - 30
  }, [inline, current?.id, disabled])

  function focus() {
    requestAnimationFrame(() => popup.current?.querySelector<HTMLButtonElement>(
      'button[aria-pressed=true],.folder-back')?.focus())
  }

  function options(group?: MediaPlaylist, button?: HTMLButtonElement) {
    if (inline && button) {
      anchor.current = button
      popup.current?.showPopover()
    }
    setActive(group)
    focus()
  }

  function close() {
    popup.current?.hidePopover()
    setHover('')
    if (!inline) toggle.current?.focus()
    else if (active) anchor.current?.focus()
  }

  function form(action: Edit['action'], group?: MediaPlaylist) {
    close()
    setEdit({ action, group })
    setWarning('')
    setName(action === 'duplicate' ? group!.name.slice(0, 71) + uiText(" — копия") : action === 'rename' ? group!.name : '')
    requestAnimationFrame(() => {
      modal.current?.showModal()
      modal.current?.querySelector('input')?.select()
    })
  }

  async function apply() {
    if (!edit || disabled) return
    try {
      if (await save({ action: edit.action, name, folder: edit.group?.id })) modal.current?.close()
    } catch (err) { setWarning((err as Error).message) }
  }

  function move(target: string, after: boolean) {
    if (!active) return
    close()
    void save({ action: after ? 'after' : 'before', folder: active.id, target })
  }

  function dragOver(event: DragEvent, target: string) {
    const data = event.dataTransfer
    if (disabled || ![trackFormat, groupFormat].some(type => data.types.includes(type))) return
    event.preventDefault()
    const copy = data.types.includes(trackFormat) && (!current || event.ctrlKey || protectedMode)
    data.dropEffect = copy ? 'copy' : 'move'
    setHover(target)
    if (!inline && !popup.current?.matches(':popover-open')) popup.current?.showPopover()
  }

  function drop(event: DragEvent, target: string) {
    const data = event.dataTransfer
    if (disabled || ![trackFormat, groupFormat].some(type => data.types.includes(type))) return
    event.preventDefault()
    event.stopPropagation()
    const folder = data.getData(groupFormat)
    const rect = event.currentTarget.getBoundingClientRect()
    close()
    if (folder) {
      const after = event.clientY >= rect.top + rect.height / 2
      if (folder !== target) void save({ action: after ? 'after' : 'before', folder, target })
    } else {
      try {
        const row = JSON.parse(data.getData(trackFormat))
        const copy = event.ctrlKey || protectedMode || !row.folder
        void save({ action: copy ? 'add' : 'move', folder: row.folder, entry: row.entry, asset: row.asset, target })
      } catch { setHover('') }
    }
  }

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      if (active && !inline) options()
      else close()
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
    event.preventDefault()
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled:not(.folder-more)'))
    const index = rows.indexOf(document.activeElement as HTMLButtonElement)
    rows[(index + (event.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length]?.focus()
  }

  const items = <>
    <button type="button" aria-pressed={!current} disabled={disabled} onClick={() => { select('all'); close() }}>
      <ListMusic/>{uiText("Все дорожки")}<small>{total}</small>
    </button>
    {paths.map(({ group, path, depth }) => <div key={group.id} className="folder-line"
      data-hover={hover === group.id} onDragOver={event => dragOver(event, group.id)}
      onDragLeave={() => setHover('')} onDrop={event => drop(event, group.id)}>
      <button type="button" disabled={disabled} draggable={!disabled} title={path} data-folder={group.id}
        onDragStart={event => {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData(groupFormat, group.id)
        }}
        style={{ paddingLeft: 9 + Math.min(7, depth) * 13 }}
        aria-pressed={group.id === current?.id} onClick={() => { select(group.id); close() }}
        onContextMenu={event => { event.preventDefault(); options(group, event.currentTarget) }}>
        <Folder/><span>{group.name}</span><small>{group.entries.length}</small>
      </button>
      <button className="folder-more" type="button" aria-label={uiText("Действия с папкой «") + path + closingQuote}
        disabled={disabled} onClick={event => options(group, event.currentTarget)}><Ellipsis/></button>
    </div>)}
  </>
  const create = <button type="button" className="icon-button" aria-label={uiText("Создать папку")} title={uiText("Создать папку")}
      disabled={disabled} onClick={() => form('create')}><Plus size={17}/></button>
  return <>
    {inline ? <div className="audio-groups">
      <div className="dock-heading"><h3>{uiText("Папки ")}<span>{groups.length}</span></h3>{create}</div>
      <div ref={list} className="folder-popup folder-list" role="group" aria-label={uiText("Аудиоплейлист")}
        data-folder={current?.id ?? 'all'} onKeyDown={navigate}>
        {items}
      </div>
    </div> : <>
      <button className="folder-trigger" type="button" ref={toggle} popoverTarget={id}
        aria-label={uiText("Аудиоплейлист")} aria-expanded={opened} disabled={disabled}
        title={current?.name ?? uiText("Все дорожки")} data-folder={current?.id ?? 'all'}
        onDragOver={event => dragOver(event, '')} onContextMenu={event => {
          event.preventDefault()
          popup.current?.showPopover()
          options(current)
        }}>
        <span>{current?.name ?? uiText("Все дорожки")}</span><ChevronDown size={14}/>
      </button>
      {create}
    </>}
    <div id={id} ref={popup} popover="auto" className="folder-popup" role="group" aria-label={uiText("Папки аудио")}
      onToggle={event => {
        const open = event.newState === 'open'
        setOpened(open)
        if (!open) { setActive(undefined); setHover(''); return }
        const box = event.currentTarget
        const rect = (inline ? anchor : toggle).current!.getBoundingClientRect()
        const above = rect.top > innerHeight - rect.bottom
        box.style.maxHeight = Math.max(120, (above ? rect.top : innerHeight - rect.bottom) - 10) + 'px'
        box.style.left = Math.max(5, Math.min(rect.left, innerWidth - box.offsetWidth - 5)) + 'px'
        box.style.top = above ? 'auto' : rect.bottom + 3 + 'px'
        box.style.bottom = above ? innerHeight - rect.top + 3 + 'px' : 'auto'
        focus()
      }}
      onKeyDown={navigate}>
      {active ? <>
        <button type="button" className="folder-back" onClick={() => inline ? close() : options()}><ArrowLeft/>{active.name}</button>
        <button type="button" onClick={() => form('rename', active)}><Pencil/>{uiText("Переименовать")}</button>
        <button type="button" onClick={() => form('create', active)}><FolderPlus/>{uiText("Создать вложенную папку")}</button>
        <button type="button" onClick={() => form('duplicate', active)}><Copy/>{uiText("Дублировать")}</button>
        <button type="button" disabled={position < 1} onClick={() => move(siblings[position - 1].group.id, false)}><ArrowUp/>{uiText("Выше")}</button>
        <button type="button" disabled={position + 1 >= siblings.length} onClick={() => move(siblings[position + 1].group.id, true)}><ArrowDown/>{uiText("Ниже")}</button>
        <button type="button" disabled={protectedMode} onClick={() => form('delete', active)}><Trash2/>{uiText("Удалить папку")}</button>
      </> : !inline && <>
        {items}
        <button type="button" className="folder-new" onClick={() => form('create')}><Plus/>{uiText("Новая папка")}</button>
      </>}
    </div>
    <dialog ref={modal} className="folder-dialog" aria-label={edit && titles[edit.action]}
      onClose={() => {
        setEdit(undefined)
        if (inline) list.current?.querySelector<HTMLButtonElement>('button[aria-pressed=true]')?.focus()
        else toggle.current?.focus()
      }}>
      {edit && <form onSubmit={event => { event.preventDefault(); void apply() }}>
        <strong>{titles[edit.action]}</strong>
        {edit.action === 'delete' ? <p>{uiText("Удалить «")}{edit.group?.name}{uiText("» со всеми вложенными папками? Записи останутся во «Всех дорожках».")}</p> : <>
          {edit.action === 'create' && edit.group && <small>{uiText("В папке «")}{edit.group.name}{closingQuote}</small>}
          <input aria-label={uiText("Название папки")} value={name} maxLength={80} placeholder={uiText("Название папки")}
            onChange={e => { setName(e.target.value); setWarning('') }}/>
        </>}
        {warning && <p role="alert">{warning}</p>}
        <footer>
          <button type="button" className="button" disabled={disabled} onClick={() => modal.current?.close()}>{uiText("Отмена")}</button>
          <button className="button primary" type="submit" disabled={disabled || (edit.action !== 'delete' && !name.trim())}>
            {edit.action === 'delete' ? uiText("Удалить") : edit.action === 'rename' ? uiText("Сохранить") : uiText("Создать")}
          </button>
        </footer>
      </form>}
    </dialog>
  </>
}
