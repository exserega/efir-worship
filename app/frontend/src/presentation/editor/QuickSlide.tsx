import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useDraftBackup } from './useDraftBackup'
import { TextCursorInput, X } from 'lucide-react'
import type { Slide } from '../../protocol'
import { sections, runStyle } from '../../display/textRuns'
import { SlideContent } from '../../display/SlideContent'
import type { SlideAction } from '../SlideMenu'
import { defaultStyle } from '../SlideAppearance'
import { CanvasEntry, type EntryPoint } from './CanvasEntry'
import { problem, useEditorHistory } from './useEditorHistory'
import { editObject, slideRatio } from './songObjects'
import { typography } from './songStyles'
import { useOverflow } from './useOverflow'
import './slide-tools.css'

interface Props {
  presentationId?: string
  initial: Slide
  slides: Slide[]
  action: Exclude<SlideAction, 'reflow'>
  enabled: boolean
  error: string
  close: () => void
  save: (before: Slide[], slides: Slide[], active: string) => Promise<Slide[] | null>
}

function paste(target: Slide, source: Slide): Slide {
  const primary = source.style?.composition?.primary
  if (primary && target.style?.composition) {
    return { ...target, ...editObject(target, 0, typography(primary), true) }
  }
  const { font, bold, text_size, align, vertical, scale, effects } = source.style ?? defaultStyle
  return { ...target, style: { ...(target.style ?? defaultStyle), font, bold, text_size, align, vertical, scale, effects } }
}

type Field = number | 'title' | 'reference'

export function QuickSlide({ presentationId, initial, slides, action, enabled, error, close, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const history = useEditorHistory(initial, initial.section, slides, true)
  const { saved, selected, dirty } = history
  const editing = action === 'quick'
  const backup = useDraftBackup(editing ? presentationId : undefined, history)
  function finish() {
    backup.discard()
    close()
  }
  const deleting = action === 'delete'
  const item = typeof action === 'object' ? paste(selected, action.copy) : selected
  const index = saved.findIndex(s => s.id === item.id)
  const layout = item.style?.composition
  const boxes = layout ? [layout.primary, ...layout.additional] : []
  const caption = initial.kind === 'title' || !initial.reference ? 'title' : 'reference'
  const fields: Field[] = layout ? boxes.flatMap((b, i) => b.hidden ? [] : [i]) :
    item.kind === 'song' ? [0] :
    initial.kind !== 'title' && !initial.reference && item.style?.theme === 'black' ? [0] : [0, caption]
  const [active, setActive] = useState<Field | undefined>(editing ? fields[0] : undefined)
  const [point, position] = useState<EntryPoint | null>(null)
  const [busy, setBusy] = useState(false)
  const [discard, ask] = useState(false)
  const warning = useOverflow(frame, item, 100)
  const invalid = editing && (problem(selected) || (!fields.length && 'Нет видимых блоков'))
  const disabled = busy || !enabled || (editing && (!dirty || !!invalid))
  const label = editing ? 'Быстрое редактирование' : deleting ? 'Удалить слайд?' : 'Вставить стиль текста'
  const linked = item.reprise ? saved.filter(s => s.reprise === item.reprise).length : 0

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    node.querySelector<HTMLElement>('.canvas-entry')?.focus()
    return () => node.close()
  }, [])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function submit() {
    if (disabled || discard) return
    const next = deleting ? saved.filter(s => s.id !== item.id) :
      editing ? history.slides : saved.map(s => s.id === item.id ? item : s)
    if (!next.length) return
    setBusy(true)
    try {
      if (await save(saved, next, next[Math.min(index, next.length - 1)].id)) finish()
    } finally { setBusy(false) }
  }
  function cancel() {
    if (busy) return
    if (dirty) ask(!discard)
    else close()
  }
  function render(text: string, field: Field) {
    if (!editing) return typeof field === 'number' && layout ? undefined : text
    if (field !== active) {
      if (!fields.includes(field) || discard || busy) return text
      const box = typeof field === 'number' ? boxes[field] : undefined
      return <span className="quick-target" onClick={e => {
        position({ x: e.clientX, y: e.clientY })
        setActive(field)
      }}>{box?.runs?.length ? sections(box.runs, text.length).map(r =>
        <span key={r.start} style={runStyle(box, r)}>{text.slice(r.start, r.end)}</span>) : text || '…'}</span>
    }
    return <CanvasEntry key={field} text={text} box={typeof field === 'number' ? boxes[field] : undefined}
      point={point} disabled={busy || discard} maxLength={field === 'title' ? 100 : field === 'reference' ? 120 : 1600}
      finish={restore => { if (restore) cancel() }}
      change={value => {
        const patch = typeof field === 'string' ? { [field]: value } :
          layout ? editObject(selected, field, { text: value }, true) : { text: value }
        history.record({ section: item.section, material: { ...selected, ...patch } }, 'text-' + field)
      }}/>
  }

  return <dialog ref={dialog} className="quick-slide" aria-label={label} data-backup={backup.written || undefined}
    onCancel={e => { e.preventDefault(); cancel() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.nativeEvent.isComposing || !(e.ctrlKey || e.metaKey)) return
      if (e.code === 'KeyS') { e.preventDefault(); if (!deleting) void submit() }
      if (!busy && !discard && ['KeyZ', 'KeyY'].includes(e.code)) {
        e.preventDefault()
        history.travel(e.code === 'KeyY' || e.shiftKey)
      }
    }}>
    <header><TextCursorInput size={16}/><strong>{label}</strong><span>{index + 1} · {item.section}</span>
      <button className="icon-button" aria-label="Закрыть" disabled={busy} onClick={cancel}><X size={16}/></button>
    </header>
    <div className="quick-frame" ref={frame} style={{ aspectRatio: slideRatio(item) }}>
      <SlideContent material={item} renderText={editing ? render : undefined}
        renderLabel={editing ? () => render(item[caption], caption) : undefined}/>
    </div>
    {backup.failure && <p role="alert">{backup.failure}</p>}
    {editing && linked > 1 && <p>Связанных слайдов с этим текстом — {linked}. Исправление затронет все повторы.</p>}
    {!editing && !deleting && <p>Изменится оформление основного текста. Положение и остальные блоки сохранятся.</p>}
    {(error || !enabled || invalid || warning) && <p role="alert">{error || (!enabled ? 'Нет связи. Черновик открыт.' : invalid || warning)}</p>}
    <footer>{discard ? <>
      <strong>Отбросить правки?</strong><button className="button" onClick={finish}>Отбросить</button>
      <button className="button primary" onClick={() => ask(false)}>Продолжить</button>
    </> : <>
      {editing && fields.length > 1 && <select aria-label="Что исправить" disabled={busy} value={active}
        onChange={e => { position(null); setActive(fields[e.target.selectedIndex]) }}>
        {fields.map(f => <option key={f} value={f}>{f === 'title' ? 'Название' : f === 'reference' ? 'Подпись' :
          f ? 'Текст ' + (f + 1) : 'Основной текст'}</option>)}
      </select>}
      <button className="button" disabled={busy} onClick={cancel}>Отмена</button>
      <button className="button primary" disabled={disabled} onClick={submit} title={deleting ? undefined : 'Ctrl+S'}>
        {busy ? 'Сохраняем…' : deleting ? 'Удалить' : editing ? 'Сохранить' : 'Применить'}</button>
    </>}</footer>
  </dialog>
}
