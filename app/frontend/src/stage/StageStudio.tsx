import { closingQuote, uiText } from '../i18n.ts'
import { useProtected } from '../presentation/serviceGuard'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Copy, Eye, Plus, Redo2, Save, Trash2, Undo2 } from 'lucide-react'
import { StageCanvas } from './StageCanvas'
import type { Content } from './StageCanvas'
import { StageHandles } from './StageHandles'
import { StageInspector } from './StageInspector'
import { block, clampBlock, starter, uniqueName } from './layout'
import { sources } from './types'
import type { Source, StageBlock, StageOperation, StageTemplate } from './types'
import './studio.css'

interface Props {
  backLabel?: string
  templates: StageTemplate[]; assigned?: StageTemplate | null; screen?: string; screenName: string
  content: Content; enabled: boolean; error: string
  send: (op: StageOperation) => Promise<boolean>; close: () => void
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function StageStudio({ backLabel = uiText("К пульту"), templates, assigned, screen, screenName, content, enabled, error, send, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const locked = useProtected()
  const [previous, saved] = useState<StageTemplate | undefined>(() => templates.find(t => t.id === assigned?.id) ?? templates[0])
  const [layout, set] = useState(() => previous ?? starter(uiText("Музыканты")))
  const [selection, select] = useState(0)
  const [past, undoStack] = useState<StageTemplate[]>([])
  const [future, redoStack] = useState<StageTemplate[]>([])
  const [preview, show] = useState(false)
  const [notice, notify] = useState('')
  const index = Math.max(0, Math.min(selection, layout.blocks.length - 1))
  const current = layout.blocks[index]
  const initial = useRef(layout)
  const dirty = !same(layout, previous ?? initial.current)
  const needsSave = !previous || dirty
  const canSave = enabled && layout.name.trim() && layout.blocks.length > 0
  const full = layout.blocks.length >= 40
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault() }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])

  function record(snapshot: StageTemplate) {
    undoStack(items => [...items.slice(-79), snapshot])
    redoStack([])
    notify('')
  }

  function change(changes: Partial<StageTemplate>) {
    const next = { ...layout, ...changes }
    if (same(next, layout)) return
    record(layout)
    set(next)
  }

  function travel(back: boolean) {
    const stack = back ? past : future
    const item = stack.at(-1)
    if (!item) return
    if (back) { undoStack(past.slice(0,-1)); redoStack([...future,layout]) }
    else { redoStack(future.slice(0,-1)); undoStack([...past,layout]) }
    set(item)
    notify('')
  }

  function patch(changes: Partial<StageBlock>) {
    change({ blocks: layout.blocks.map((b,i) => i === index ? clampBlock({ ...b, ...changes }) : b) })
  }

  function append(value: StageBlock) {
    if (full) return
    change({ blocks: [...layout.blocks, clampBlock(value)] })
    select(layout.blocks.length)
  }

  function duplicate() {
    if (current) append({ ...current, id: crypto.randomUUID(), x: current.x + 36, y: current.y + 36 })
  }

  function remove() {
    change({ blocks: layout.blocks.filter((_,i) => i !== index) })
    select(Math.max(0,index-1))
  }

  function reorder(direction: number) {
    const blocks = layout.blocks.slice()
    blocks.splice(index,1)
    blocks.splice(index + direction,0,current)
    change({blocks})
    select(index + direction)
  }

  function discard() {
    return !dirty || confirm(uiText("Закрыть макет «") + layout.name + uiText("» без сохранения?"))
  }

  function open(item?: StageTemplate, copy = false) {
    if (!copy && !discard()) return
    const fresh = starter(uniqueName(templates,uiText("Новый макет")))
    saved(copy ? undefined : item)
    set(copy ? { ...layout, id: fresh.id, name: uniqueName(templates, layout.name.slice(0,68) + uiText(" · копия")) }
      : item ?? { ...fresh, blocks: [] })
    select(0)
    notify('')
    undoStack([])
    redoStack([])
  }

  async function save(apply: boolean) {
    if (!canSave) return
    const template = { ...layout, name: layout.name.trim() }
    if (needsSave && !await send({ kind: 'save', template, previous, apply, screen })) return
    set(template)
    saved(template)
    if (apply) {
      if (needsSave || await send({ kind: 'assign', screen, template_id: template.id })) close()
    } else notify(uiText("Сохранено · экраны без изменений"))
  }

  async function erase() {
    if (!previous || !confirm(uiText("Удалить шаблон «") + previous.name + closingQuote + '?')) return
    if (await send({ kind: 'delete', template_id: previous.id })) open(templates.find(t => t.id !== previous.id))
  }

  return <dialog ref={dialog} className="stage-studio" aria-label={uiText("Редактор сценических макетов")}
    onCancel={e => { e.preventDefault(); if (preview) show(false); else if (discard()) close() }}
    onKeyDown={e => {
      e.stopPropagation()
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.code === 'KeyS') {
        e.preventDefault()
        if (e.target instanceof HTMLInputElement && e.target.type === 'number') {
          e.target.blur()
          requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>('[data-save]')?.click())
        } else void save(false)
        return
      }
      if (preview || (e.target as HTMLElement).closest('input, select, textarea')) return
      if (ctrl && ['KeyZ','KeyY','KeyD'].includes(e.code)) {
        e.preventDefault()
        if (e.code === 'KeyD') duplicate()
        else travel(e.code === 'KeyZ' && !e.shiftKey)
      } else if (current && e.key === 'Delete') remove()
      else if (current && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const step = e.shiftKey ? 10 : 1
        patch({ x: current.x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0),
          y: current.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0) })
      }
    }}>
    <header>
      <button onClick={() => { if (discard()) close() }}><ArrowLeft/>{backLabel}</button>
      <strong>{uiText("Макеты сцены")}</strong>
      <input aria-label={uiText("Название макета")} maxLength={80} value={layout.name} onChange={e => change({name:e.target.value})}/>
      <button title={uiText("Отменить")} disabled={!past.length} onClick={() => travel(true)}><Undo2/></button>
      <button title={uiText('Повторить', 'redo')} disabled={!future.length} onClick={() => travel(false)}><Redo2/></button>
      <button aria-pressed={preview} onClick={() => show(!preview)}><Eye/>{preview ? uiText("К правке") : uiText("Просмотр")}</button>
      <button data-save disabled={!canSave || !needsSave} onClick={() => void save(false)}><Save/>{uiText("Сохранить")}</button>
      <button className="stage-apply" disabled={!canSave} onClick={() => void save(true)}>
        {needsSave ? uiText("Сохранить и применить") : uiText("Применить")} · {screenName}
      </button>
    </header>
    <div className="stage-workspace" data-preview={preview}>
      {!preview && <aside>
        <h3>{uiText("Шаблоны")}</h3>
        <div className="stage-icons">
          <button onClick={() => open()}><Plus/>{uiText("Новый")}</button>
          <button title={uiText("Копировать макет")} onClick={() => open(undefined,true)}><Copy/></button>
          <button title={uiText("Удалить макет")} disabled={!enabled || locked || !previous || dirty} onClick={() => void erase()}><Trash2/></button>
        </div>
        {templates.map(t => <button className="stage-row" key={t.id} aria-pressed={t.id === layout.id}
          onClick={() => { if (layout.id !== t.id) open(t) }}>{t.name}</button>)}
        {!previous && <button className="stage-row" aria-pressed="true">{layout.name || uiText("Без названия")} *</button>}
        <h3>{uiText("Объекты")}</h3>
        {layout.blocks.map((b,i) => <button key={b.id} className="stage-row" aria-pressed={i === index}
          onClick={() => select(i)}>{i+1} · {b.source === 'text' ? b.text || sources.text : sources[b.source]}</button>)}
      </aside>}
      <main>
        {!preview && <div className="stage-tools">
          {(Object.keys(sources) as Source[]).map(src =>
            <button key={src} disabled={full} onClick={() => append(block(src, layout.blocks.length))}><Plus/>{sources[src]}</button>)}
        </div>}
        <div className="stage-canvas-space">
          <div className="stage-canvas-size">
            <StageCanvas {...content} layout={layout} sample={!preview} layers={{...content.layers!, hidden:false}}>
              {!preview && <StageHandles layout={layout} selected={index} select={select} preview={set}
                commit={start => { if (!same(start,layout)) record(start) }}/>}
            </StageCanvas>
            {!layout.blocks.length && !preview && <p>{uiText("Выберите тип блока над холстом")}</p>}
          </div>
        </div>
      </main>
      {!preview && <aside>
        <label>{uiText("Фон макета")}<input type="color" value={layout.background} onChange={e => change({background:e.target.value})}/></label>
        {current && <StageInspector key={current.id} block={current} index={index} count={layout.blocks.length}
          patch={patch} reorder={reorder} duplicate={duplicate} remove={remove}/>}
      </aside>}
    </div>
    <footer><span>1920 × 1080</span><span role="status">{error || notice || (needsSave ? uiText("Черновик") : uiText("Сохранено"))}</span>
      <span>{preview ? uiText("Данные программы") : uiText("Стрелки — сдвиг · Shift — 10 пикселей · Alt — без привязки")}</span></footer>
  </dialog>
}
