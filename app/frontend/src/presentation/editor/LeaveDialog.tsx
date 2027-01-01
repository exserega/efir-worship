import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef } from 'react'
import { Save } from 'lucide-react'

interface Props {
  note?: string
  conflict: boolean
  title: string
  count: number
  busy: boolean
  enabled: boolean
  error: string
  resume: () => void
  discard: () => void
  save: () => void
}

export function LeaveDialog({ note, conflict, title, count, busy, enabled, error, resume, discard, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    keep.current?.focus()
    return () => node.close()
  }, [])
  return <dialog ref={dialog} className="editor-leave" aria-labelledby="leave-title" aria-describedby="leave-info"
    onCancel={e => { e.preventDefault(); e.stopPropagation(); if (!busy) resume() }}
    onKeyDown={e => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
        e.preventDefault()
        if (enabled && !busy) save()
      }
      if (e.key === 'Tab') {
        const buttons = [...dialog.current!.querySelectorAll<HTMLButtonElement>('button:enabled')]
        const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
        e.preventDefault()
        buttons[(current + buttons.length + (e.shiftKey ? -1 : 1)) % buttons.length]?.focus()
      }
    }}>
    <h2 id="leave-title">{uiText("Сохранить изменения перед выходом?")}</h2>
    <div id="leave-info">
      <strong>{title || uiText("Новый слайд")}{count > 0 && uiText(" и ещё ") + count}</strong>
      <p>{conflict ? uiText("Оригинал изменился или закрыт. Правки можно сохранить отдельной копией.") : note ?? uiText("Изменится оригинал в библиотеке. Кадр в зале останется прежним.")}</p>
    </div>
    {(error || (!enabled && !busy)) && <p role="alert">{error || uiText("Нет связи с сервером. Продолжите правку или дождитесь подключения.")}</p>}
    <footer>
      <button type="button" className="button discard" disabled={busy} onClick={discard}>{uiText("Отбросить правки")}</button>
      <button type="button" ref={keep} className="button" disabled={busy} onClick={resume}>{uiText("Продолжить правку")}</button>
      <button type="button" className="button primary" disabled={!enabled || busy} onClick={save}>
        <Save size={15}/>{busy ? uiText("Сохраняем…") : conflict ? uiText("Сохранить копию…") : uiText("Сохранить и выйти")}
      </button>
    </footer>
  </dialog>
}
