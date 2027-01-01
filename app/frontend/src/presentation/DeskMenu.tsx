import { uiText } from '../i18n.ts'
import { Check, ChevronDown, PanelsTopLeft, ShieldCheck, X } from 'lucide-react'
import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { ServiceMode } from './serviceGuard'
import { createPortal } from 'react-dom'
import { profileIds, profileNames, useDesk, type ProfileId } from './deskProfiles'
import './desk-menu.css'

function Preview({ id }: { id: ProfileId }) {
  const { layout } = useDesk()
  const { library, libraryOpen, outputs, media, mediaOpen } = layout(id)
  const left = libraryOpen ? Math.max(6, Math.min(17, library / 32)) : 0
  const right = Math.max(9, Math.min(19, outputs / 32))
  const bottom = mediaOpen ? Math.max(6, Math.min(16, media / 32)) : 0
  return <svg width="54" height="32" viewBox="0 0 54 32" fill="currentColor" aria-hidden="true">
    {left > 0 && <rect width={left - 2} height={32 - bottom} rx="1"/>}
    <rect x={left} width={52 - left - right} height={32 - bottom} rx="1" opacity=".32"/>
    <rect x={54 - right} width={right} height="32" rx="1" opacity=".72"/>
    {bottom > 0 && <rect y={34 - bottom} width={52 - right} height={bottom - 2} rx="1"/>}
  </svg>
}

export function DeskMenu() {
  const service = useContext(ServiceMode)!
  const { active, current, sessionOnly, select, update } = useDesk()
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [open, setOpen] = useState(false)

  useLayoutEffect(() => {
    if (!open) return
    const node = dialog.current!
    function position() {
      const rect = trigger.current!.getBoundingClientRect()
      const top = Math.max(6, Math.min(innerHeight - node.scrollHeight - 10, rect.bottom + 4))
      node.style.top = top + 'px'
      node.style.maxHeight = (innerHeight - top - 6) + 'px'
      node.style.left = Math.max(6, Math.min(rect.right - node.offsetWidth, innerWidth - node.offsetWidth - 6)) + 'px'
    }
    node.showModal()
    position()
    node.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
    window.addEventListener('resize', position)
    return () => {
      window.removeEventListener('resize', position)
      node.close()
    }
  }, [open])

  function close() {
    dialog.current?.close()
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  return <>
    <button ref={trigger} type="button" className="desk-menu-button" aria-haspopup="dialog"
      aria-expanded={open} aria-description={profileNames[active]} data-warning={sessionOnly} onClick={() => setOpen(true)}
      data-protected={service.active} title={(service.active ? uiText("Режим служения включён · ") : '') +
        uiText("Панели · ") + profileNames[active] + (sessionOnly ? uiText(" · Только до перезагрузки") : '')}>
      <span className="toolbar-symbol" aria-hidden="true">{service.active ? <ShieldCheck/> : <PanelsTopLeft/>}<ChevronDown/></span>
      {service.active ? uiText("Служение") : uiText("Панели")}
    </button>
    {open && createPortal(<dialog ref={dialog} aria-label={uiText("Раскладка пульта")} className="desk-menu"
      onCancel={event => { event.preventDefault(); close() }}
      onClick={event => { if (event.target === event.currentTarget) close() }}>
      <div>
        <header>{uiText("Раскладка пульта")}
          <button type="button" className="icon-button" aria-label={uiText("Закрыть")} onClick={close}><X size={17}/></button>
        </header>
        <div className="desk-options" onKeyDown={event => {
          const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
          const i = buttons.indexOf(event.target as HTMLButtonElement)
          const delta = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
          if (!delta) return
          event.preventDefault()
          buttons[(i + delta + buttons.length) % buttons.length].focus()
        }}>
          {profileIds.map(id => <button key={id} type="button" aria-pressed={id === active}
            onClick={() => { select(id); close() }}>
            <Preview id={id}/>{profileNames[id]}{id === active && <Check size={17} aria-hidden="true"/>}
          </button>)}
        </div>
        <div className="desk-visibility">
          <label><input type="checkbox" checked={current.libraryOpen}
            onChange={event => update({ libraryOpen: event.target.checked })}/>{uiText("Библиотека")}</label>
          <label><input type="checkbox" checked={current.mediaOpen}
            onChange={event => update({ mediaOpen: event.target.checked })}/>{uiText("Медиатека")}</label>
        </div>
        <p role="status" data-warning={sessionOnly}>{sessionOnly
          ? uiText("Сохранить не удалось. Настройки действуют до перезагрузки.")
          : uiText("Размеры и видимость панелей сохраняются для каждой раскладки на этом пульте.")}</p>
        <label className="service-toggle">
          <input type="checkbox" checked={service.active} onChange={e => service.change(e.target.checked)}
            aria-label={uiText("Режим служения")} aria-describedby="service-explanation"/>
          <strong>{uiText("Режим служения")}</strong>
          <span id="service-explanation">{uiText("Защищает от удаления материалов и смены экранов. Показ и правка доступны.")}</span>
        </label>
        {service.temporary && <p role="alert" data-warning="true">{uiText("После перезагрузки проверьте режим служения.")}</p>}
      </div>
    </dialog>, document.body)}
  </>
}
