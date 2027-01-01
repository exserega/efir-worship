import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react'
import { useProtected, protectionHint } from '../serviceGuard'
import { VersionDialog } from '../versions/VersionDialog'
import type { LibraryCommand } from '../libraryProtocol'
import type { Action } from './actions'
import './row-menu.css'

interface Target {
  title:string
  origin:HTMLElement
  actions:Action[]
  x:number
  y:number
  direct?:Action
}

export function useRowMenu(enabled:boolean, error:string, command:LibraryCommand) {
  const locked = useProtected()
  const [target, set] = useState<Target>()
  const [version, history] = useState<string>()
  function row(title:string, actions:() => Action[]) {
    return {
      'aria-haspopup':'menu' as const,
      onContextMenu(event:MouseEvent<HTMLElement>) {
        event.preventDefault()
        event.stopPropagation()
        if (!enabled) return
        const origin = event.currentTarget
        const rect = origin.getBoundingClientRect()
        set({title, origin, actions:actions(), x:event.clientX || rect.left+20, y:event.clientY || rect.bottom})
      },
      onKeyDown(event:KeyboardEvent<HTMLElement>) {
        if (!enabled) return
        const menu = event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')
        const key = event.ctrlKey && event.code === 'KeyD' ? 'Ctrl+D' : event.key
        if (!menu && !['F2','Delete','Ctrl+D'].includes(key)) return
        const options = actions()
        const direct = options.find(a => a.key === key)
        if (!menu && !direct) return
        if (locked && (direct?.danger || direct?.removesItem)) { event.preventDefault(); event.stopPropagation(); return }
        event.preventDefault()
        event.stopPropagation()
        if (event.repeat) return
        const origin = event.currentTarget
        const rect = origin.getBoundingClientRect()
        if (direct && !direct.input) { void direct.run('',0); return }
        set({title,origin,x:rect.left+20,y:rect.bottom,actions:options,direct})
      },
    }
  }
  function prompt(title:string, action:Action, origin:HTMLElement) {
    set({title,origin,x:0,y:0,actions:[action],direct:action})
  }
  const menu = version ? <VersionDialog id={version} command={command} enabled={enabled} error={error}
    close={() => history(undefined)}/> :
    target && <RowMenu target={target} error={error} enabled={enabled} close={() => set(undefined)}/>
  return {row, prompt, history, menu}
}

function SizeFields({initial='1920x1080'}:{initial?:string}) {
  const presets = ['1920x1080','1920x720','1280x720','1024x768','800x600']
  const [size, choose] = useState(presets.includes(initial) ? initial : 'custom')
  const [width,height] = (size === 'custom' ? initial : size).split('x')
  return <>
    <label>{uiText("Размер слайдов")}<select value={size} onChange={e => choose(e.target.value)}>
      {presets.map(s =>
        <option key={s} value={s}>{s.replace('x',' × ')}</option>)}
      <option value="custom">{uiText("Свой размер…")}</option>
    </select></label>
    <div className="row-dimensions" key={size}>
      <label>{uiText("Ширина, px")}<input name="value" type="number" required min={100} max={8192}
        defaultValue={width} readOnly={size !== 'custom'}/></label>
      <label>{uiText("Высота, px")}<input name="height" type="number" required min={100} max={8192}
        defaultValue={height} readOnly={size !== 'custom'}/></label>
    </div>
  </>
}

function RowMenu({target,error,enabled,close}:{
  target:Target; error:string; enabled:boolean; close:() => void
}) {
  const locked = useProtected()
  const box = useRef<HTMLDialogElement>(null)
  const [action, select] = useState(target.direct)
  const [failed, fail] = useState('')
  const [busy, wait] = useState(false)
  useLayoutEffect(() => {
    const node = box.current!
    target.origin.classList.add('rail-target')
    node.showModal()
    const position = () => {
      if (action) { node.style.left = node.style.top = ''; return }
      node.style.left = Math.max(5,Math.min(target.x,innerWidth-node.offsetWidth-5)) + 'px'
      node.style.top = Math.max(5,Math.min(target.y,innerHeight-node.offsetHeight-5)) + 'px'
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(node)
    window.addEventListener('resize',position)
    const input = node.querySelector<HTMLInputElement>('input[type=text]')
    if (input) { input.focus(); input.select() }
    else node.querySelector<HTMLElement>('select,button')?.focus({preventScroll:true})
    return () => {
      observer.disconnect()
      target.origin.classList.remove('rail-target')
      window.removeEventListener('resize',position)
      node.close()
    }
  },[action,target])
  function dismiss() {
    if (busy) return
    close()
    target.origin.focus({preventScroll:true})
  }
  async function submit(option:Action, value='', height=0) {
    if (!enabled || busy) return
    wait(true)
    fail('')
    try {
      if (await option.run(value,height) === false) fail(uiText("Изменения не сохранены."))
      else close()
    } catch (e) { fail((e as Error).message) }
    finally { wait(false) }
  }
  function keys(event:KeyboardEvent) {
    event.stopPropagation()
    if (action || !['ArrowDown','ArrowUp','Home','End'].includes(event.key)) return
    event.preventDefault()
    const buttons = [...box.current!.querySelectorAll<HTMLButtonElement>('button:enabled')]
    const current = buttons.findIndex(b => b === document.activeElement)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length-1 :
      (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length
    buttons[next]?.focus()
  }
  return <dialog className="rail-popup" data-form={!!action} ref={box} aria-label={action?.label ?? target.title}
    onKeyDown={keys} onContextMenu={e => e.preventDefault()}
    onCancel={e => {e.preventDefault();dismiss()}} onPointerDown={e => {
      if (e.target === e.currentTarget && !action) dismiss()
    }}>
    {action ? <form onSubmit={e => {
      e.preventDefault()
      const data = new FormData(e.currentTarget)
      const value = String(data.get('value') ?? '').trim()
      if (action.input === 'title' && !value) {fail(uiText("Введите название."));return}
      void submit(action,value,Number(data.get('height')))
    }}>
      <h3>{action.label.replace(/…$/,'')}</h3>
      <strong>{target.title}</strong>
      {action.input === 'title' && <label>{uiText("Название")}<input type="text" name="value" defaultValue={action.initial}
        required maxLength={100}/></label>}
      {action.input === 'choice' && <label>{uiText("Куда")}<select name="value">
        {action.options?.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}
      </select></label>}
      {action.input === 'size' && <SizeFields initial={action.initial}/>}
      {action.hint && <p>{action.hint}</p>}
      <footer>
        <button className="button" type="button" onClick={dismiss}>{uiText("Отмена")}</button>
        <button className="button" data-danger={action.danger} disabled={!enabled || busy || action.blocked}>
          {action.submit ?? (action.danger ? uiText("Удалить") : uiText("Сохранить"))}</button>
      </footer>
    </form> : <div role="menu" aria-label={target.title}>
      {target.actions.map(option => <button key={option.label} role="menuitem" type="button"
        aria-label={option.label} data-divide={option.divide} data-danger={option.danger}
        title={locked && (option.danger || option.removesItem) ? protectionHint : undefined}
        disabled={!enabled || busy || (locked && (option.danger || option.removesItem))}
        onClick={() => { if (option.input) select(option); else void submit(option) }}>
        <option.icon size={15}/>{option.label}{option.key && <kbd>{option.key}</kbd>}
      </button>)}
    </div>}
    {failed && <p role="alert">{error || failed}</p>}
  </dialog>
}
