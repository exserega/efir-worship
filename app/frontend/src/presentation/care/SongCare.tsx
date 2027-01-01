import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ListChecks } from 'lucide-react'
import type { LibraryCommand } from '../libraryProtocol'
import { CareDetails, summary } from './CareDetails'
import { useSongCare } from './useSongCare'
import './care.css'

interface Props { command: LibraryCommand; enabled: boolean; error: string }
const plural = new Intl.PluralRules('ru')
function count(n: number) {
  const form = plural.select(n)
  return n + (form === 'one' ? uiText(" песню") : form === 'few' ? uiText(" песни") : uiText(" песен"))
}

export function CareButton({ compact, ...tools }: Props & { compact?: boolean }) {
  const [visible, show] = useState(false)
  return <>
    <button type="button" className={compact ? 'icon-button' : undefined}
      aria-haspopup="dialog" title={uiText("Проверить песни…")} aria-label={uiText("Проверить песни…")} onClick={() => show(true)}>
      <ListChecks size={16}/>{!compact && uiText("Проверить песни…")}
    </button>
    {visible && <SongCare {...tools} close={() => show(false)}/>}
  </>
}

export function SongCare({ command, enabled, error, close }: Props & { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [key, select] = useState('')
  const care = useSongCare(command, enabled, close)
  const { rows, checking, saving, failure } = care
  const index = Math.max(0, rows.findIndex(row => row.key === key))
  const current = rows[index]
  const busy = checking || saving
  const problem = failure === 'load' ? uiText("Не удалось загрузить песни. Проверьте связь и откройте проверку заново.")
    : failure === 'check' ? uiText("Не удалось пересчитать замечания. Откройте проверку заново.")
    : failure === 'command' ? error || uiText("Команда не выполнена. Проверьте связь и повторите.")
    : !enabled && !saving ? uiText("Нет связи с пультом") : ''

  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    list.current!.focus()
    return () => node.close()
  }, [])
  useLayoutEffect(() => {
    list.current?.children[index]?.scrollIntoView({ block:'nearest' })
  }, [index, current?.key])
  useLayoutEffect(() => {
    if (!saving && (care.notice || failure === 'command')) list.current?.focus()
  }, [saving, care.notice, failure])

  function dismiss() {
    if (!saving) close()
  }
  return createPortal(<dialog ref={modal} className="song-care" aria-labelledby="care-title"
    onCancel={e => { e.preventDefault(); dismiss() }}
    onClick={e => { e.stopPropagation(); if (e.target === e.currentTarget) dismiss() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); dismiss() }
      if (current && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        const next = rows[index + (e.key === 'ArrowDown' ? 1 : -1)]
        if (next) select(next.key)
        list.current?.focus()
      }
    }}>
    <header><h2 id="care-title">{uiText("Проверка песен")}</h2><span role="status">{care.progress}</span></header>
    {problem && <p role="alert">{problem}</p>}
    {care.notice && <p role="status">{care.notice}</p>}
    <div className="care-body">
      <div className="care-list" ref={list} tabIndex={0} role="listbox" aria-label={uiText("Песни с замечаниями")}
        aria-activedescendant={current && 'care-' + index}>
        {rows.map((row, i) => <div key={row.key} id={'care-' + i} role="option" aria-selected={i === index}
          onClick={() => { select(row.key); list.current?.focus() }}>
          <strong>{row.title}</strong>
          {!!row.changes.size && <Check size={16} aria-label={uiText("Отмечено")}/>}
          <small>{row.findings.map(summary).join(' · ')}</small>
        </div>)}
      </div>
      {current ? <CareDetails key={current.key} row={current} enabled={enabled} busy={busy}
        toggle={care.toggle} open={care.open}/> :
        <div className="care-empty">{checking ? uiText("Ищем замечания…") : !failure && uiText("Замечаний нет")}</div>}
    </div>
    <footer>
      <button className="button primary" disabled={busy || !enabled || !care.count || failure === 'load'} onClick={care.save}>
        {saving ? uiText("Сохранение…") : uiText("Исправить отмеченное · ") + count(care.count)}
      </button>
      <button className="button" disabled={saving} onClick={close}>{uiText("Закрыть")}</button>
    </footer>
  </dialog>, document.body)
}
