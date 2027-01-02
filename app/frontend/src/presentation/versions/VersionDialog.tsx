import { closingQuote, numberLabel, uiText, uiLocale } from '../../i18n.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Copy, History, RefreshCw, RotateCcw, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { readVersions, type VersionHistory } from '../../transport/versions'
import type { LibraryCommand } from '../libraryProtocol'
import { useProtected } from '../serviceGuard'
import { sameDeck } from '../editor/DraftDialog'
import { copyName } from '../rail/actions'
import { VersionComparison } from './VersionComparison'
import './versions.css'

type Props = {
  id: string
  command: LibraryCommand
  enabled: boolean
  error: string
  close: () => void
}

const stamp = new Intl.DateTimeFormat(uiLocale, {dateStyle:'short', timeStyle:'medium'})

export function VersionDialog({id, command, enabled, error, close}: Props) {
  const modal = useRef<HTMLDialogElement>(null)
  const [data, update] = useState<VersionHistory>()
  const [request, load] = useState<{ number?: number }>({})
  const [loading, wait] = useState(true)
  const [failure, report] = useState('')
  const [failed, reject] = useState(false)
  const [previous, compare] = useState(false)
  const [action, ask] = useState<'restore' | 'copy'>()
  const [title, rename] = useState('')
  const [busy, sending] = useState(false)
  const [notice, inform] = useState('')
  const locked = useProtected()
  const head = data?.versions[0]
  const selected = data?.versions.find(v => v.number === data.selected)
  const current = head?.number === selected?.number
  const unavailable = loading || !!failure || !enabled || busy
  const identical = useMemo(() => !data || current ||
    (head?.title === selected?.title && sameDeck(data.current, data.slides)), [data, current, head, selected])
  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    readVersions(id, request.number, controller.signal).then(value => {
      if (!controller.signal.aborted) update(value)
    }).catch(e => {
      if (!controller.signal.aborted) report((e as Error).message)
    }).finally(() => { if (!controller.signal.aborted) wait(false) })
    return () => controller.abort()
  }, [id, request])
  useLayoutEffect(() => {
    const root = modal.current!
    if (action === 'copy') root.querySelector('input')?.select()
    if (action === 'restore') root.querySelector<HTMLButtonElement>('.version-cancel')?.focus()
  }, [action])

  function refresh(number?: number) {
    ask(undefined)
    wait(true)
    report('')
    reject(false)
    load({number})
  }
  function cancel() {
    if (busy) return
    if (!action) return close()
    ask(undefined)
    reject(false)
  }
  async function apply() {
    if (!head || !selected || !data || unavailable || !action) return
    sending(true)
    reject(false)
    try {
      const ok = await command(action === 'restore'
        ? {kind:'restore_version', id, head:head.number, number:selected.number, library_id:data.library_id}
        : {kind:'save_draft_copy', id, title:title.trim(), slides:data.slides})
      if (!ok) { reject(true); return }
      if (action === 'restore') {
        inform(uiText('Версия ') + numberLabel + selected.number + uiText(" восстановлена. Предыдущая доступна в истории."))
        compare(false)
        refresh()
      } else {
        ask(undefined)
        inform(uiText("В библиотеке создана копия «") + title.trim() + closingQuote + '.')
      }
    } finally { sending(false) }
  }

  return createPortal(<dialog className="version-dialog" ref={modal} aria-labelledby="versions-title"
    onCancel={e => { e.preventDefault(); cancel() }}
    onKeyDown={e => { e.stopPropagation(); if (e.ctrlKey && e.code === 'KeyS') e.preventDefault() }}>
    <header>
      <History size={21}/>
      <div><h2 id="versions-title">{uiText("История изменений")}</h2><p>{head?.title}</p></div>
      <button className="icon-button" aria-label={uiText("Обновить историю")} disabled={busy || loading}
        onClick={() => { inform(''); refresh() }}><RefreshCw size={16}/></button>
      <button autoFocus className="icon-button" aria-label={uiText("Закрыть историю")} disabled={busy} onClick={close}><X size={19}/></button>
    </header>
    {data && head && selected && <div className="version-body">
      <nav aria-label={uiText("Сохранённые версии")} onKeyDown={e => {
        if (!['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return
        const buttons = Array.from(e.currentTarget.querySelectorAll('button'))
        const index = buttons.indexOf(e.target as HTMLButtonElement)
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : index + (e.key === 'ArrowUp' ? -1 : 1)
        e.preventDefault()
        buttons[next]?.focus()
        buttons[next]?.click()
      }}>
        {data.versions.map((row, i) => <button key={row.number} disabled={busy || !!action}
          aria-pressed={row.number === (loading ? request.number ?? data.selected : data.selected)}
          onClick={() => { inform(''); compare(!i); refresh(row.number) }}>
          <span>{numberLabel}{row.number} · {row.saved_ms ? stamp.format(row.saved_ms) : uiText("Без даты")}</span>
          {!i && <b>{uiText("Текущая")}</b>}
          <strong>{row.summary}</strong>
        </button>)}
      </nav>
      <div className="version-details" aria-busy={loading}>
        {data.versions.length === 1 && <p>{uiText("Предыдущих версий пока нет. Они появятся после правки.")}</p>}
        {!current && data.previous && <div className="version-switch">
          <button aria-pressed={!previous} disabled={!!action} onClick={() => compare(false)}>{uiText("Сравнить с текущей")}</button>
          <button aria-pressed={previous} disabled={!!action} onClick={() => compare(true)}>{uiText("Что изменилось")}</button>
        </div>}
        {loading ? <p role="status">{uiText("Загружаем версию…")}</p> : <VersionComparison key={selected.number + ':' + previous} data={data} previous={current || previous}/>}
      </div>
    </div>}
    {(failure || failed) && <p role="alert">{failure || error || uiText("Не удалось сохранить. Обновите историю.")}</p>}
    {loading && !data && <p role="status">{uiText("Загружаем историю…")}</p>}
    {notice && <p role="status">{notice}</p>}
    {data && selected && <footer>
      {action === 'copy' ? <label>{uiText("Название копии")}<input value={title} maxLength={100} disabled={busy}
        onChange={e => rename(e.target.value)}/></label> :
        <p>{action === 'restore' ? uiText('Вернуть ', 'version') + numberLabel + selected.number + uiText(" во всех планах? Текущая версия останется в истории.") :
          locked ? uiText("Режим служения защищает оригинал. Можно сохранить копию.") :
          uiText("До 30 версий. Кадр в зале останется прежним.")}</p>}
      {action ? <>
        <button className="button version-cancel" disabled={busy} onClick={cancel}>{uiText("Отмена")}</button>
        <button className="button primary" disabled={unavailable || (action === 'copy' ? !title.trim() : locked)}
          onClick={() => void apply()}>{action === 'copy' ? uiText("Создать копию") : uiText("Да, восстановить")}</button>
      </> : <>
        <button className="button" disabled={unavailable || !data.slides.length}
          onClick={() => { inform(''); rename(copyName(selected.title)); ask('copy') }}>
          <Copy size={15}/>{uiText("Сохранить копию…")}</button>
        <button className="button primary" disabled={unavailable || locked || identical}
          onClick={() => { inform(''); compare(false); ask('restore') }}>
          <RotateCcw size={15}/>{uiText("Восстановить…")}</button>
      </>}
    </footer>}
  </dialog>, document.body)
}
