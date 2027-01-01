import { uiText } from '../../i18n.ts'
import { CopyPlus, FolderPen, MoreHorizontal, Pencil, Trash2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Slide } from '../../protocol'
import type { Presets, Theme } from '../slideTools'
import { ToolMenu } from '../editor/ToolMenu'
import type { Target } from './layouts'
import { nameTaken } from './library'
import { specimen } from './ThemeSample'

export type TileAction = 'edit' | 'copy' | 'rename' | 'remove'

interface Props {
  theme:Theme
  example?:Slide
  target:Target
  own:boolean
  editable:boolean
  saved:boolean
  busy:boolean
  enabled:boolean
  hover:() => void
  select:() => void
  run:(action:TileAction) => void
}

export function ThemeTile({ theme,example,target,own,editable,saved,busy,enabled,hover,select,run }:Props) {
  const tile = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (!saved) return
    tile.current?.scrollIntoView({ block:'center' })
    tile.current?.focus({ preventScroll:true })
  },[saved])
  return <div className="theme-tile-wrap" data-saved={saved}>
    <button type="button" ref={tile} disabled={!enabled} aria-label={theme.name} onMouseEnter={hover} onFocus={hover} onClick={select}>
      {example ? specimen(theme,example,target) : <span className="theme-missing">{uiText("Нет макета")}</span>}
      <span title={theme.name}>{theme.name}</span>
    </button>
    {editable && <div className="theme-tile-tools">
      <button type="button" className="icon-button" aria-label={uiText("Изменить ")+theme.name} title={own ? uiText("Изменить тему") : uiText("Создать свою на основе этой")}
        disabled={busy} onClick={() => run('edit')}><Pencil size={14}/></button>
      {own && <ToolMenu label={uiText("Действия · ")+theme.name} icon={<MoreHorizontal size={15}/>}>
        <button type="button" onClick={() => run('copy')}><CopyPlus size={15}/>{uiText("Создать копию")}</button>
        <button type="button" onClick={() => run('rename')}><FolderPen size={15}/>{uiText("Название и папка…")}</button>
        <button type="button" onClick={() => run('remove')}><Trash2 size={15}/>{uiText("Удалить…")}</button>
      </ToolMenu>}
    </div>}
  </div>
}

export function RenameTheme({ theme,presets,cancel,save }:{
  theme:Theme; presets:Presets; cancel:() => void; save:(name:string, folder:string) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [name,rename] = useState(theme.name)
  const [folder,group] = useState(theme.folder ?? '')
  const taken = nameTaken(presets,name,theme.name)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  },[])
  return <dialog ref={dialog} className="editor-leave theme-rename" aria-labelledby="rename-theme"
    onCancel={e => { e.preventDefault(); e.stopPropagation(); cancel() }} onKeyDown={e => e.stopPropagation()}>
    <form onSubmit={e => { e.preventDefault(); if (name.trim() && !taken) save(name.trim(),folder.trim()) }}>
      <h2 id="rename-theme">{uiText("Название и папка")}</h2>
      <label>{uiText("Название")}<input autoFocus maxLength={100} value={name} onChange={e => rename(e.target.value)} onFocus={e => e.target.select()}/></label>
      <label>{uiText("Папка")}<input list="gallery-folders" maxLength={42} placeholder={uiText("Мои темы")} value={folder} onChange={e => group(e.target.value)}/></label>
      <datalist id="gallery-folders">{[...new Set(presets.theme.flatMap(t => t.folder || []))].map(n => <option key={n} value={n}/>)}</datalist>
      {taken && <p role="alert">{uiText("Это название уже занято")}</p>}
      <footer><button type="button" className="button" onClick={cancel}>{uiText("Отмена")}</button>
        <button className="button primary" disabled={!name.trim() || taken}>{uiText("Сохранить")}</button></footer>
    </form>
  </dialog>
}
