import { closingQuote, numberLabel, uiText } from '../i18n.ts'
import { useDraftBackup } from './editor/useDraftBackup'
import { sameDeck } from './editor/DraftDialog'
import type { Draft } from './editor/draftStore'
import { SaveCopyDialog } from './editor/SaveCopyDialog'
import { SimilarControls } from './editor/SimilarControls'
import { useSongWidths } from './editor/useSongWidths'
import { applySongFont } from './editor/songStyles'
import { SlideGrid } from './editor/SlideGrid'
import { ReflowDialog } from './editor/ReflowDialog'
import { FreeLayout } from './editor/FreeLayout'
import { useTextRange } from './editor/useTextRange'
import { SlideNavigator } from './editor/SlideNavigator'
import { LeaveDialog } from './editor/LeaveDialog'
import { ArrowLeft, Link2Off, Paintbrush, Redo2, Save, Undo2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Command, Material, Slide, State } from '../protocol'
import { EditorOutputs } from './editor/EditorOutputs'
import { DesignPanel } from './editor/DesignPanel'
import { useStyleBrush } from './editor/useStyleBrush'
import { useEditorActions } from './editor/useEditorActions'
import { useEditorShortcuts } from './editor/useEditorShortcuts'
import { SongDialog } from './editor/SongDialog'
import { StyleDialog } from './editor/StyleDialog'
import { blankSlide, problem, useEditorHistory } from './editor/useEditorHistory'
import { SelectionInspector } from './editor/SelectionInspector'
import { toggleIndex } from './editor/selection'
import { offsets } from './editor/CanvasEntry'
import { addAt, splitFrame } from './editor/textFrames'
import type { Point } from './editor/gridDrop'
import { animateBlock, songMotion } from './editor/animateBlock'
import { editObject, type BoxPatch } from './editor/songObjects'
import { CanvasTools } from './editor/CanvasTools'
import { CheckPanel } from './editor/CheckPanel'
import { EditorRail, type Panel } from './editor/EditorRail'
import { EditorToast, useToast } from './editor/EditorToast'
import type { FindHandle } from './editor/FindReplace'
import { useHall } from './editor/hallBackdrop'
import { InsertPanel } from './editor/InsertPanel'
import { LyricsPanel } from './editor/LyricsPanel'
import { Rehearsal } from './editor/Rehearsal'
import { SlideBackdrop } from './editor/SlideBackdrop'
import { titleFrom } from './editor/songEdit'
import { EditorInspector } from './editor/EditorInspector'
import { useSongTools } from './editor/useSongTools'
import { SelectionBar, StageTools } from './editor/StageTools'
import { StylePanel } from './editor/StylePanel'
import { useSlideOps } from './editor/useSlideOps'
import { EditorFonts } from './editor/EditorFonts'
import { EditorCanvas } from './EditorCanvas'
import { InsertDialog } from '../live/InsertDialog'
import { defaultStyle } from './SlideAppearance'

// Название нужно библиотеке и поиску. Если его не ввели, берём первую строку текста.
function named(slide: Slide): Slide {
  return slide.title.trim() ? slide : { ...slide, title: titleFrom(slide.text) || slide.section.slice(0, 100) || uiText("Слайд") }
}

interface Props {
  libraryId?: string
  recovered?: Draft
  storageWarning?: string
  state: State
  command: (payload: Command) => Promise<boolean>
  sending: boolean
  reflow: boolean
  startSong: boolean
  initial: Slide | null
  slides: Slide[]
  presentationId?: string
  presentation: string
  defaultSection: string
  sections: string[]
  error: string
  enabled: boolean
  onClose: () => void
  onClearError: () => void
  retrying: (before: Slide[], slides: Slide[]) => boolean
  onSave: (before: Slide[], slides: Slide[], active: string) => Promise<Slide[] | null>
}

export function SlideEditor({ libraryId, retrying, recovered, storageWarning, state, command, sending, reflow, startSong, initial, slides: original, presentation, presentationId, defaultSection, sections, enabled, error, onClose, onClearError, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const form = useRef<HTMLFormElement>(null)
  const [font, previewFont] = useState<string>()
  const textField = useRef<HTMLTextAreaElement>(null)
  const canvasEntry = useRef<(index: number) => void>(null)
  const returnFocus = useRef<HTMLElement | null>(null)
  const restoreEntry = useRef<(() => void) | null>(null)
  const [selection, select] = useState<number[]>([])
  const [pane, setPane] = useState<Panel>(initial ? 'slides' : 'properties')
  const selectObject = (i: number) => { range.select(); select([i]) }
  const [reflowing, redistribute] = useState<'direct' | 'editor'>()
  const [grid, setGrid] = useState((recovered ? recovered.slides.find(s => s.id === recovered.active) : initial)?.kind === 'song' || startSong)
  const [inserting, insert] = useState<'camera' | 'web'>()
  const [free, showFree] = useState(false)
  const [songOpen, openSong] = useState(false)
  const history = useEditorHistory(initial, defaultSection, original, false, presentationId, recovered)
  const backup = useDraftBackup(presentationId && libraryId + '/' + presentationId, history, recovered?.id, recovered?.song)
  const [copy, showCopy] = useState(false)
  const [songInput, resumeSong] = useState(recovered?.song)
  const changedSource = useMemo(() => state.library?.presentation_id !== presentationId ||
    !sameDeck(history.saved, state.plan), [state.library?.presentation_id, state.plan, presentationId, history.saved])
  const { slides, selected, draft, dirty, changes, record } = history
  const ready = useMemo(() => slides.every(s => s.title.trim()) ? slides : slides.map(named), [slides])
  const sameLibrary = libraryId === state.library_id
  const conflict = changedSource && !(error && retrying(history.saved, ready))
  useSongWidths(dialog, grid ? slides : [selected], grid, history.similar.setWidths)
  const { batchSelection } = history
  const painter = useStyleBrush(draft.material, update, selectObject)
  const [gallery, showGallery] = useState<'effects' | 'motion'>()
  const [preview, setPreview] = useState(false)
  const [saving, setSaving] = useState(false)
  const [confirmation, setConfirmation] = useState(false)
  const [notice, setNotice] = useState<{ error?: string; status?: string }>({})
  const tips = useToast(slides)
  const find = useRef<FindHandle>(null)
  const [dressed, dress] = useState<Map<string, Slide>>()
  const [rehearsing, rehearse] = useState(false)
  const [hallOn, setHall] = useState(() => localStorage.getItem('efir-editor-hall') === 'true')
  const halls = useHall(slides, state, hallOn || rehearsing || pane === 'properties')

  useEffect(() => {
    dialog.current?.showModal()
    if (startSong) openSong(true)
    if (reflow) redistribute('direct')
  }, [startSong, reflow])
  const nested = copy || confirmation || preview || songOpen || free || rehearsing || !!reflowing || !!inserting
  useEditorShortcuts(dialog, form, nested, dirty, travel)
  const ops = useSlideOps(history, saving || nested || !!painter.brush, resetTools, tips.notify)
  const actions = useEditorActions({ history, busy: saving || nested || !!painter.brush, grid, selection, ops,
    notify: tips.notify, reset: resetTools, go, select: selectObject, pick: select, edit: i => canvasEntry.current?.(i),
    prepare: (slide, point) => { go(slide); clear(slide.id, point) }, add: addText })

  function update(patch: Partial<Material>, group?: string | object) {
    painter.cancel()
    setNotice({})
    record({ ...draft, material: { ...draft.material, ...patch } }, group)
  }

  function travel(redo: boolean) {
    if (saving || confirmation || preview) return
    const origin = document.activeElement
    const object = origin?.matches('.canvas-object,.grid-line,[data-object]')
    const card = origin?.matches('[data-slide]')
    setNotice({})
    painter.cancel()
    range.select()
    batchSelection.clear()
    const id = history.travel(redo)
    if (id && id !== selected.id) resetTools()
    if (id && (object || card)) requestAnimationFrame(() => {
      const root = form.current
      if (!root || (document.activeElement !== document.body && document.activeElement !== origin &&
        document.activeElement !== dialog.current)) return
      const selector = object ? '.canvas-object[aria-pressed=true],.grid-card[data-current=true] .grid-line[data-chosen=true]' :
        '[data-slide][aria-current=true]'
      root.querySelector<HTMLElement>(selector)?.focus({preventScroll:true})
    })
  }

  function resetTools() {
    range.select()
    painter.clearTarget()
    select(pane === 'text' ? [0] : [])
    showGallery(undefined)
    restoreEntry.current = null
    previewFont(undefined)
    setNotice({})
    onClearError()
  }

  function resume() {
    setConfirmation(false)
    requestAnimationFrame(() => {
      if (restoreEntry.current) {
        restoreEntry.current()
        return
      }
      const target = returnFocus.current
      if (target?.isConnected) target.focus({ preventScroll: true })
      else textField.current?.focus({ preventScroll: true })
    })
  }

  function go(slide: Slide | 'close') {
    if (saving) return
    if (slide === 'close') return dirty ? setConfirmation(true) : onClose()
    if (slide.id === selected.id) return
    resetTools()
    batchSelection.clear()
    if (!slide.style?.composition) painter.cancel()
    if (slide.kind !== 'song') setGrid(false)
    history.focus(slide.id)
  }
  // Новый слайд песни сразу готов к вводу слов.
  function addSlide(at: number) {
    if (!ops.insert(at)) return
    requestAnimationFrame(() => { selectObject(0); canvasEntry.current?.(0) })
  }
  function addBlank() {
    if (saving || slides.length >= 300) return
    resetTools()
    batchSelection.clear()
    setGrid(false)
    const next = blankSlide(selected.section || defaultSection)
    history.commit([...slides, next], next.id)
    setPane('properties')
  }
  function toggleHall(on: boolean) {
    setHall(on)
    localStorage.setItem('efir-editor-hall', String(on))
  }

  async function submit(close = false) {
    if (!sameLibrary || preview || songOpen || saving || !enabled || !dirty) return
    const invalid = ready.findIndex(problem)
    if (invalid >= 0) {
      const slide = slides[invalid], reason = problem(ready[invalid])
      setConfirmation(false)
      go(slide)
      setPane(!slide.section.trim() || slide.title.trim().length > 100 ? 'properties' : 'text')
      setNotice({ error: uiText("Слайд ") + (invalid + 1) + ' — ' + reason })
      requestAnimationFrame(() => form.current?.reportValidity())
      return
    }
    if (!form.current?.checkValidity()) {
      setPane('text')
      setConfirmation(false)
      requestAnimationFrame(() => form.current?.reportValidity())
      return
    }
    if (conflict && presentationId) {
      setConfirmation(false)
      onClearError()
      showCopy(true)
      return
    }
    setSaving(true)
    setNotice({})
    try {
      const result = await onSave(history.saved, ready, selected.id)
      if (!result) return
      backup.discard()
      if (close) onClose()
      else {
        history.confirm(result)
        setNotice({ status: many ? uiText("Слайды сохранены") : uiText("Слайд сохранён") })
      }
    } finally { setSaving(false) }
  }

  const { material } = draft
  const layout = material.style?.composition
  const objects = layout ? [{ ...layout.primary, text: material.text }, ...layout.additional] : []
  const available = selection.filter(i => objects[i])
  const indices = available.length || !selection.length ? available : [0]
  const index = indices[0] ?? 0
  const multiple = indices.length > 1
  const range = useTextRange(indices.length === 1 ? objects[index] : undefined, selected.id + ':' + index)
  const mode = layout && indices.length === 1 ? gallery : undefined
  const lyrics = material.kind === 'song'
  const panel = mode ?? (!lyrics && ['lyrics', 'check'].includes(pane) ? 'text' : pane)
  function openPanel(next: Panel) {
    dress(undefined)
    showGallery(undefined)
    if (!matchMedia('(max-width: 840px)').matches) return setPane(next)
    // На узком экране панель стоит под сеткой. Показываем её сразу после нажатия.
    flushSync(() => setPane(next))
    if (next !== 'slides' && next !== 'closed') {
      dialog.current?.querySelector('.design-panel, .studio-inspector')?.scrollIntoView({ block: 'start' })
    }
  }
  function tool(next: 'effects' | 'motion') {
    painter.cancel()
    showGallery(mode === next ? undefined : next)
  }
  function changeObject(patch: BoxPatch, group?: string) {
    update(editObject(material, index, patch),
      group ? index + ':' + group : 'text' in patch || 'color' in patch || typeof Object.values(patch)[0] === 'number'
        ? index + ':' + Object.keys(patch)[0] : undefined)
  }
  const insertion = useRef<{ id: string; point?: Point } | undefined>(undefined)
  function clear(id: string, point?: Point) {
    insertion.current = { id, point }
    resetTools()
    select([])
  }
  function split() {
    const node = dialog.current?.querySelector<HTMLElement>('.canvas-entry')
    const result = splitFrame(material, index, node ? offsets(node)?.start : undefined)
    if (typeof result === 'string') return setNotice({ error: uiText("Слайд ") + (slides.indexOf(selected) + 1) + ' — ' + result })
    node?.blur()
    update({ text: result.text, style: { ...material.style!, composition: result.composition } })
    selectObject(index + 1)
  }
  function addText() {
    if (!layout) return
    const point = !indices.length && insertion.current?.id === selected.id ? insertion.current.point : undefined
    update({ style: { ...material.style!, composition: addAt(layout, point) } })
    selectObject(objects.length)
    canvasEntry.current?.(objects.length)
  }
  const number = slides.findIndex((slide) => slide.id === selected?.id) + 1

  const others = changes.size - Number(changes.has(selected.id))
  const many = others > 0
  const canvasMaterial = dressed?.get(selected.id) ?? painter.preview ?? (font === undefined ? material : {
    ...material, ...(layout ? editObject(material, index, range.patch({ font })) :
      { style: { ...(material.style ?? defaultStyle), font: font || null } }),
  })
  const applyLabel = uiText("К выбранным · ") + batchSelection.ids.size
  const historyDisabled = saving || Boolean(confirmation) || preview
  const allFonts = material.kind === 'song' ? (family: string) => {
    const next = applySongFont(slides, selected, family)
    if (next.some((s, i) => slides[i] !== s)) history.commit(next)
  } : undefined

  const song = useSongTools(history, tips.notify, resetTools)

  const tools = layout && <CanvasTools group={multiple && <SelectionInspector indices={indices} layout={layout} clear={() => selectObject(index)}
      change={composition => update({ style: { ...material.style!, composition } })}/>}
    text={indices.length === 1 ? { key: selected.id + '-' + index, previewFont, box: range.effective ?? objects[index], allFonts, colors: song.colors,
      painting: !!painter.brush, copy: () => painter.toggle(index), text: range.excerpt ?? objects[index].text,
      change: (patch, group) => changeObject(range.patch(patch), group), disabled: saving } : undefined}
    mode={mode} animated={!!objects[index]?.entrance} tool={tool} arrange={() => {
      openPanel('text')
      requestAnimationFrame(() => dialog.current?.querySelector<HTMLInputElement>('.metric input[aria-label="X"]')?.focus())
    }} split={lyrics ? split : undefined} canSplit={!saving && !objects[index]?.pinned && layout.additional.length < 20}
    add={addText} canAdd={!saving && layout.additional.length < 20}/>
  const extras = <>
    {batchSelection.ids.size > 0 && <SelectionBar slides={slides} selected={selected} ids={batchSelection.ids} saving={saving}
      bulk={actions.bulk} section={ops.section} clear={batchSelection.clear}/>}
    <StageTools hall={hallOn} setHall={toggleHall} rehearse={() => { painter.cancel(); rehearse(true) }}
      check={lyrics ? () => openPanel(panel === 'check' ? 'slides' : 'check') : undefined} issues={song.issues.length} checking={panel === 'check'}/>
  </>

  return <EditorFonts slides={slides}><dialog ref={dialog} aria-labelledby="editor-title" className="editor studio-editor"
    onCancel={(event) => {
      // Esc вложенного окна закрывает только это окно.
      if (event.target !== event.currentTarget) return
      event.preventDefault()
      if (confirmation) resume()
      else if (painter.brush) painter.cancel()
      else if (mode) showGallery(undefined)
      else if (document.activeElement?.matches('.lyrics-panel textarea')) (document.activeElement as HTMLElement).blur()
      else if (batchSelection.ids.size) batchSelection.clear()
      else if (layout && selection.length) { range.select(); select([]) }
      else go('close')
    }}>
    <form ref={form} noValidate onContextMenu={actions.onContextMenu} onKeyDown={e => {
      if (e.ctrlKey && e.key === 'Enter' && !e.nativeEvent.isComposing && layout && material.kind === 'song' &&
          !saving && (e.target as HTMLElement).closest('.canvas-entry')) {
        e.preventDefault()
        split()
        return
      }
      if ((e.ctrlKey || e.metaKey) && !e.altKey && ['KeyF', 'KeyH'].includes(e.code) && lyrics) {
        e.preventDefault()
        // Следующие буквы сразу попадают в строку поиска.
        flushSync(() => openPanel('lyrics'))
        find.current?.open()
        return
      }
      range.shortcut(e, changeObject)
      if (!e.defaultPrevented) actions.onKeyDown(e.nativeEvent)
    }} onSubmit={event => { event.preventDefault(); if (!confirmation) void submit() }}
      onFocusCapture={event => {
        const node = event.target
        if (node.closest('.studio-inspector, .canvas-object, .canvas-entry')) {
          restoreEntry.current = null
          returnFocus.current = node
        }
      }}>
      <header className="studio-top">
        <button className="button" type="button" disabled={saving} onClick={() => go('close')}>
          <ArrowLeft size={16} />{uiText(" К показу")}
        </button>
        <div className="studio-title"><h2 id="editor-title">{uiText("Редактор слайдов")}</h2>
          {selected.reprise && slides.some(s => s.id !== selected.id && s.reprise === selected.reprise)
            ? <button type="button" className="unlink" disabled={saving} title={uiText("Текст меняется во всех повторах. Нажмите для отделения.")}
              onClick={() => actions.detach(selected.id)}><Link2Off size={15}/>{uiText("Отделить повтор")}</button>
            : <span title={presentation}>{presentation}</span>}</div>
        {layout && material.kind === 'song' && <SimilarControls history={history} saving={saving}/>}
        {layout && material.kind === 'song' && batchSelection.ids.size > 0 && <button className="button apply-song" type="button" disabled={saving}
          aria-label={applyLabel} title={uiText("Перенести оформление и расположение на другие слайды")}
          onClick={() => setPreview(true)}><Paintbrush size={16} /><span>{applyLabel}</span></button>}
        <EditorOutputs state={state} slide={material} command={command} presentationId={presentationId}
          disabled={!sameLibrary || !enabled || historyDisabled}/>
        <div className="studio-history">
          <button className="icon-button" type="button" aria-label={uiText("Отменить")} title={uiText("Отменить (Ctrl+Z)")}
            disabled={historyDisabled || !history.canUndo} onClick={() => travel(false)}><Undo2 size={16} /></button>
          <button className="icon-button" type="button" aria-label={uiText('Повторить', 'redo')} title={uiText("Повторить (Ctrl+Y)")}
            disabled={historyDisabled || !history.canRedo} onClick={() => travel(true)}><Redo2 size={16} /></button>
          <span className="studio-save-status" role="status" data-backup={backup.written ? ' · ' + uiText('На ПК ') + backup.written : undefined}
            title={backup.written ? uiText("Черновик на этом ПК · ") + backup.written : undefined}>{many ? uiText("Изменено · ") + changes.size : dirty ? uiText("Есть правки") : notice.status}</span>
        </div>
        <button className="button primary" disabled={saving || !enabled || !sameLibrary || Boolean(confirmation) || !dirty}>
          <Save size={15} /> {saving ? uiText("Сохраняем…") : conflict && dirty ? uiText("Сохранить копию…") : uiText("Сохранить")}
        </button>
      </header>
      {notice.error && <p className="studio-notice" role="alert">{notice.error}</p>}
      {(storageWarning || backup.failure) && <p className="studio-notice" role="alert">{backup.failure || storageWarning}</p>}
      {!sameLibrary && <p className="studio-notice" role="alert">{uiText("Подключена другая библиотека. Вернитесь к исходной базе, чтобы записать правки.")}</p>}
      {sameLibrary && conflict && dirty && !copy && <p className="studio-notice" role="status">
        {state.library?.presentation_id === presentationId ? uiText("Оригинал изменился.") : uiText("Открыта другая презентация.")}{uiText(" Сохраните правки отдельной копией.")}</p>}
      {error && !confirmation && !copy && <p className="studio-notice" role="alert">{error}</p>}
      {!enabled && !saving && !sending && <p className="studio-notice" role="status">{uiText("Сервер недоступен. Правки сохранятся в редакторе до восстановления связи.")}</p>}
      <div className="studio-layout" data-panel={panel} data-grid={grid}>
        <EditorRail panel={panel === 'text' && !lyrics ? 'lyrics' : panel} open={openPanel}/>
        {panel === 'lyrics' && <LyricsPanel slides={slides} selected={selected} material={material} saving={saving} ops={ops} go={go}
          change={(text, block) => update(layout ? editObject(material, block, { text }) : { text }, block + ':text')}
          replace={song.replace} insertSong={() => openSong(true)} close={() => openPanel('slides')} find={find}/>}
        {panel === 'styles' && <StylePanel slides={slides} selected={selected} marked={batchSelection.ids} saving={saving} preview={dress}
          fail={tips.notify} close={() => openPanel('slides')} apply={(next, name, skipped) => {
            history.commit(next)
            tips.notify(uiText("Стиль «") + name + closingQuote + (skipped.length ? uiText(' применён. Без изменений ') + numberLabel + skipped.join(', ') : uiText(" применён")), true)
          }}/>}
        {panel === 'check' && <CheckPanel issues={song.issues} slides={slides} saving={saving} go={go} fix={song.fix} close={() => openPanel('slides')}/>}
        {panel === 'insert' && <InsertPanel saving={saving} full={slides.length >= 300} close={() => openPanel('slides')} commands={{
          song: () => { painter.cancel(); openSong(true) },
          next: lyrics ? () => addSlide(slides.indexOf(selected)) : undefined,
          blank: addBlank, text: layout && layout.additional.length < 20 ? addText : undefined,
          feed: kind => { painter.cancel(); insert(kind) },
        }}/>}
        {mode && <DesignPanel slideNumber={number} key={selected.id + ':' + index} mode={mode} box={objects[index]} index={index}
          song={mode === 'motion' ? songMotion(slides, selected, index, objects[index], next => {
            setNotice({})
            history.commit(next)
          }) : undefined}
          change={mode === 'motion' ? (patch, group) => {
            setNotice({})
            const next = animateBlock(selected,material,index,patch)
            // Анимация принадлежит одной рамке, даже при связанном оформлении «Подобных».
            history.commit(slides.map(s => s.id === selected.id ? next : s),selected.id,
              group && selected.id + ':' + index + ':' + group)
          } : changeObject} disabled={saving} close={() => showGallery(undefined)} />}
        <SlideNavigator similar={history.similar} grid={grid} setGrid={next => {
          if (next !== grid) { resetTools(); painter.cancel(); batchSelection.clear(); setGrid(next) }
        }} slides={slides} selected={selected} material={material} presentation={presentation}
          strip={pane !== 'slides'} marked={batchSelection.ids} capture={batchSelection.capture}
          add={() => lyrics ? addSlide(slides.indexOf(selected)) : addBlank()} changed={changes} saving={saving}
          onPlace={(moving, anchor, after) => { setNotice({}); history.place(moving, anchor, after) }} go={go} />
        {grid ? <SlideGrid clear={clear} selection={batchSelection} history={history} material={canvasMaterial} saving={saving} tools={tools}
          index={indices[0]} brush={painter.brush} go={go} select={selectObject} range={range.select}
          change={(text, at) => update(layout ? editObject(material, at, { text }) : { text }, at + ':text')}
          startEntry={canvasEntry} auto={() => redistribute('editor')}
          ops={ops} add={addSlide} hall={hallOn ? halls : undefined} dressed={dressed} extras={extras}/> :
        <EditorCanvas clear={layout ? point => clear(selected.id, point) : undefined} key={selected.id} range={range.select} excerpt={range.excerpt} material={canvasMaterial} startEntry={canvasEntry}
          tools={tools} extras={extras} hall={hallOn ? halls.get(selected.id) : undefined}
          free={!layout && ['text', 'title'].includes(material.kind) ? () => showFree(true) : undefined}
          disabled={saving}
          remember={restore => { restoreEntry.current = restore }}
          changeText={(text, at) => {
            if (typeof at === 'string') update({ [at]: text }, at)
            else update(layout ? editObject(material, at, { text }) : { text }, at + ':text')
          }}
          controls={layout && !saving ? { indices, brush: painter.brush, text: material.text, song: material.kind === 'song',
            select: ids => {
              if (ids.length !== 1) showGallery(undefined)
              painter.cancel()
              range.select()
              select(ids)
            },
            fit: () => update(editObject(material, index, { sizing: 'auto' })),
            change: (composition, group, text = material.text) => update({ text, style: { ...material.style!, composition } }, group) } : undefined} />}
        <EditorInspector arranging={panel === 'text'} material={material} selected={selected} number={number} sections={sections} saving={saving}
          objects={objects} indices={indices} field={textField} update={update} changeObject={changeObject} select={select} add={addText}
          choose={(i, extend) => painter.brush ? painter.brush.apply(i) : select(extend ? toggleIndex(indices, i) : [i])}
          section={section => { setNotice({}); record({ ...draft, section }, 'section') }}
          transfer={() => { setPane('slides'); setPreview(true) }} previewFont={previewFont} allFonts={allFonts}
          write={() => { selectObject(0); if (!material.text) canvasEntry.current?.(0) }}
          backdrop={panel === 'properties' && <SlideBackdrop key={selected.id} slide={selected} first={lyrics ? song.slides[0] : undefined}
            hall={halls.get(selected.id)} saving={saving} change={(slide, media) => {
              history.commit(slides.map(s => s.id === slide.id ? { ...s, actions: { ...s.actions, media: media || undefined } } : s))
              tips.notify(media ? uiText("Фон включится со слайдом ") + (slides.indexOf(slide) + 1) : uiText("Фон снят"), true)
            }}/>}/>
      </div>
      {actions.menu}
      <EditorToast toast={tips.toast} hide={tips.hide} undo={() => travel(false)}/>
    </form>
    {rehearsing && <Rehearsal slides={lyrics ? song.slides : slides} start={selected.id} halls={halls} close={id => {
      rehearse(false)
      const slide = slides.find(s => s.id === id)
      if (slide) go(slide)
    }}/>}
    {copy && presentationId && <SaveCopyDialog state={state} presentation={presentation} id={presentationId}
      original={history.saved} slides={ready} command={command} error={error} enabled={enabled && sameLibrary}
      cancel={() => { onClearError(); showCopy(false) }} saved={backup.discard} close={onClose}/>}
    {confirmation && <LeaveDialog conflict={conflict} title={changes.has(selected.id) ? material.title : uiText("Презентация")} count={changes.has(selected.id) ? others : 0}
      busy={saving} enabled={enabled && sameLibrary} error={error} resume={resume} discard={() => { backup.discard(); onClose() }}
      save={() => void submit(true)} />}
    {reflowing && <ReflowDialog slides={slides} index={number - 1}
      close={() => reflowing === 'direct' ? onClose() : redistribute(undefined)}
      apply={(next, id) => {
        history.commit(next, id)
        resetTools()
        setPane('slides')
        redistribute(undefined)
      }}/>}
    {inserting && <InsertDialog material={material} kind={inserting} close={() => insert(undefined)}
      apply={feeds => {
        update({ title:material.title.trim() || feeds[0]?.name || '',
          style:{ ...(material.style ?? defaultStyle), feeds:feeds.length ? feeds : undefined } })
        insert(undefined)
      }}/>}
    {free && <FreeLayout material={material} style={material.style ?? defaultStyle}
      close={() => showFree(false)} apply={composition => {
        update({ style: { ...(material.style ?? defaultStyle), composition } })
        showFree(false)
        selectObject(0)
        setPane('properties')
      }} />}
    {songOpen && <SongDialog restored={songInput} backup={backup.setSong} failure={backup.failure} slides={slides} index={number - 1} fresh={!history.saved.some(s => s.id === selected.id)}
      close={() => {
        backup.setSong(undefined)
        resumeSong(undefined)
        if (startSong && !history.saved.length && !dirty) { backup.discard(); onClose() }
        else openSong(false)
      }} apply={(next, id) => {
        backup.setSong(undefined)
        resumeSong(undefined)
        history.commit(next, id)
        resetTools()
        setPane('slides')
        setGrid(true)
        openSong(false)
      }} />}
    {preview && layout && <StyleDialog width={history.similar.width} separate={history.similar.separate} marked={batchSelection.ids} slides={slides} selected={selected.id} layout={layout} index={index}
      close={() => setPreview(false)} apply={batch => {
        history.commit(slides.map(slide => batch.get(slide.id)?.after ?? slide))
        batchSelection.clear()
        setNotice({})
        setPreview(false)
      }} />}
  </dialog></EditorFonts>
}
