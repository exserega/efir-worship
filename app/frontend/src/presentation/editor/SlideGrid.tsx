import { uiText } from '../../i18n.ts'
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { GridMove } from './GridMove'
import { useGridDrag } from './useGridDrag'
import { moveSelection } from './selection'
import { SimilarMark } from './SimilarControls'
import { GridZoom } from './GridZoom'
import type { useGridSelection } from './useGridSelection'
import { Check, FoldHorizontal, Link2, Plus, Scaling, SquareSplitVertical, TriangleAlert } from 'lucide-react'
import { HallPicture, type Hall } from './hallBackdrop'
import { SectionMenu } from './SectionMenu'
import { canMerge } from './songEdit'
import type { SlideOps } from './useSlideOps'
import { CurvedText } from '../../display/CurvedText'
import { SlideContent } from '../../display/SlideContent'
import { MotionCopy, isExtended } from '../../display/MotionCopy'
import { copyText } from '../../display/SongCanvas'
import { type Span } from '../../display/textRuns'
import type { Material, Slide } from '../../protocol'
import { sectionColors } from '../sectionColors'
import { CanvasEntry, type EntryPoint } from './CanvasEntry'
import { GridPosition } from './GridPosition'
import { placeFrame, removeFrame, type Placement, type BlockAt } from './frameTransfer'
import type { Point } from './gridDrop'
import { canvasPoint } from './textFrames'
import { editObject, slideRatio } from './songObjects'
import type { useEditorHistory } from './useEditorHistory'
import { useOverflow } from './useOverflow'
import type { Brush } from './useStyleBrush'

interface Props {
  selection: ReturnType<typeof useGridSelection>
  history: ReturnType<typeof useEditorHistory>
  material: Material
  saving: boolean
  tools: ReactNode
  index?: number
  brush?: Brush
  go: (slide: Slide) => void
  select: (index: number) => void
  range: (span?: Span) => void
  change: (text: string, block: number) => void
  startEntry: Ref<(index: number) => void>
  clear: (id: string, point?: Point) => void
  auto: () => void
  ops: SlideOps
  add: (at: number) => void
  hall?: Map<string, Hall>
  dressed?: Map<string, Slide>
  extras: ReactNode
}

function GridFrame({ brush, similar, slide: original, current, preview, render, choose, number, changed, marked, first, hall, section, split }: {
  hall?: Hall
  section: ReactNode
  split?: () => void
  brush?: Brush
  similar: Props['history']['similar']
  marked: boolean
  first: boolean
  slide: Slide
  current: boolean
  preview: boolean
  render: (slide: Slide, text: string, index: number) => ReactNode
  choose: (point?: Point) => void
  number: number
  changed: boolean
}) {
  const slide = current || preview || original.kind !== 'song' ? original : similar.read(original).frame
  const [over, hover] = useState<number>()
  // Примерка не сдвигает область щелчка даже при смене ширины текста.
  const sample = useMemo(() => {
    const layout = slide.style?.composition
    if (!brush || over == null || !layout || over > layout.additional.length) return
    return { ...slide, ...editObject(slide, over, brush.style) }
  }, [slide, over, brush])
  const canvas = useRef<HTMLDivElement>(null)
  const warning = useOverflow(canvas, slide, 100)
  return <div className="grid-card" data-current={current} data-card={number} data-slide-id={slide.id} data-marked={marked} data-start={first}
    onClick={e => { const node = e.target as HTMLElement
      if (!node.closest('.grid-text,button')) choose(canvasPoint(node, e.clientX, e.clientY)) }}>
    <div className={'studio-canvas' + (hall ? ' has-background' : '')} ref={canvas} style={{ aspectRatio: slideRatio(slide) }}
      onPointerOver={e => {
        if (!brush) return
        const line = (e.target as Element).closest<HTMLElement>('[data-block]')
        hover(line ? Number(line.dataset.block) : undefined)
      }} onPointerLeave={() => hover(undefined)}>
      <HallPicture hall={hall}/>
      <SlideContent material={slide} renderText={(text, block) => render(slide, text, block)}/>
      {sample && <div className="grid-brush-preview" aria-hidden="true"><SlideContent material={sample}/></div>}
    </div>
    <div className="grid-foot">
      <button className="grid-caption" type="button" data-slide={number} onClick={() => choose()} aria-current={current}
        aria-label={uiText("Слайд ") + (number + 1) + ' · ' + slide.section}>
        <b data-changed={changed}>{number + 1}</b><span className="section-room">{slide.section}</span>
        <SimilarMark similar={similar} id={slide.id}/>
        {marked && <Check size={15} aria-label={uiText("Выбран для оформления")}/>}
        {slide.reprise && <Link2 size={14} aria-label={uiText("Связанный повтор")}/>}
        {warning && <strong title={warning}><TriangleAlert size={14}/>{warning}</strong>}
      </button>
      {section}
      {split && <button type="button" className="icon-button grid-split" title={uiText("Разделить на два слайда")} aria-label={uiText("Разделить слайд ") + (number + 1)}
        onClick={split}><SquareSplitVertical size={16}/></button>}
    </div>
  </div>
}

type Entry = { id: string; block: number; point: EntryPoint | null; all?: boolean }

export function SlideGrid({ selection, history, material, saving, tools, brush, go, select, range, change, index, startEntry, auto, clear, ops, add, hall, dressed, extras }: Props) {
  const { slides, changes, selected, record } = history
  const active = slides.indexOf(selected)
  const viewport = useRef<HTMLDivElement>(null)
  const [entry, edit] = useState<Entry>()
  const [message, setMessage] = useState<{ text: string; target: typeof selected }>()
  const hint = message?.target === selected ? message.text : ''
  function report(text: string, target = selected) {
    setMessage(text ? { text, target } : undefined)
  }
  function place(from: BlockAt, to: number, point: Point) {
    const read = (i: number) => history.similar.read(slides[i]).frame
    return placeFrame(read(from.slide), from.block, read(to), to, point)
  }
  const drag = useGridDrag(viewport, changeLayout, place, move)
  const { marker } = drag
  const colors = useMemo(() => sectionColors(slides), [slides])
  const layout = material.style?.composition
  function changeLayout(composition: NonNullable<typeof layout>, key?: string | object, text = material.text) {
    if (saving) return
    record({ section: selected.section, material: { ...selected, text, style: { ...selected.style!, composition } } }, key)
  }
  useImperativeHandle(startEntry, () => block => edit({ id: selected.id, block, point: null, all: true }), [selected.id])
  useLayoutEffect(() => {
    if (viewport.current?.querySelector('.grid-line:active')) return
    viewport.current?.querySelector('[data-current=true]')?.scrollIntoView({ block: 'nearest' })
  }, [selected.id, active])

  function focusLine(at: BlockAt) {
    requestAnimationFrame(() => viewport.current?.querySelector<HTMLElement>(
      '[data-card="' + at.slide + '"] [data-block="' + at.block + '"]'
    )?.focus({ preventScroll: true }))
  }
  function move(from: BlockAt, result: Placement) {
    if (saving) return
    const next = [...slides]
    next[from.slide] = removeFrame(history.similar.read(slides[from.slide]).frame, from.block)
    next[result.slide] = result.target
    history.commit(next, result.target.id)
    edit(undefined)
    selection.clear()
    select(result.block)
    focusLine(result)
    report(uiText("Рамка перенесена на слайд ") + (result.slide + 1), result.target)
  }
  function render(slide: Slide, i: number, text: string, block: number) {
    const current = active === i
    const style = slide.style?.composition
    const box = block === 0 ? style?.primary : style?.additional[block - 1]
    if (slide.kind !== 'song') return style ? undefined : text
    const alignSelf = box && { left: 'flex-start', center: 'center', right: 'flex-end' }[box.align]
    if (current && entry?.id === slide.id && entry.block === block) {
      return <span className="grid-text" data-wrap={box?.sizing === 'wrap'} style={{ alignSelf }}><CanvasEntry box={box} range={range} text={text} point={entry.point} selectAll={entry.all}
        disabled={saving} maxLength={1600} change={value => change(value, block)}
        finish={restore => {
          edit(undefined)
          if (restore) focusLine({ slide: i, block })
        }}/></span>
    }
    const chosen = current && index === block
    const curved = box?.effects?.curve && text && !text.includes('\n')
    const at = { slide: i, block }
    function choose(point?: EntryPoint | null) {
      if (saving) return
      if (brush && style) {
        const next = { ...slide, ...editObject(slide, block, brush.style) }
        history.commit(slides.map(s => s.id === slide.id ? next : s), slide.id)
        brush.cancel()
        selection.clear()
        select(block)
        report('')
        return
      }
      go(slide)
      select(block)
      report('')
      if (point !== undefined) edit({ id: slide.id, block, point })
    }
    return <>
      {chosen && box && style && isExtended(box) && <MotionCopy box={box} text={text} layout={style}/>}
      <span className="grid-text" data-wrap={box?.sizing === 'wrap'} style={{ alignSelf }} data-curved={!!curved}>
        <span className="canvas-copy grid-line" data-chosen={chosen} data-curved={!!curved} data-block={block}
            data-preview={marker?.slide === i && marker.block === block}
            role="button" aria-label={uiText("Слайд ") + (i + 1) + uiText(", текст ") + (block + 1)} tabIndex={saving ? -1 : 0}
            aria-pressed={chosen}
            onPointerDown={e => {
              if (saving || brush || e.button || !e.isPrimary || e.ctrlKey || e.metaKey || e.shiftKey) return
              choose()
              if (text) drag.begin(e, at, style ?? undefined)
            }}
            onClick={() => choose()} onDoubleClick={e => choose({ x: e.clientX, y: e.clientY })}
            onKeyDown={e => {
              if (saving) return
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                choose(e.key === 'Enter' ? null : undefined)
              } else if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
                e.preventDefault()
                const up = e.key === 'ArrowUp'
                const target = i + (up ? -1 : 1)
                if (slides[target]?.kind !== 'song') return
                const result = place(at, target, { x: .5, y: up ? 1 : 0 })
                if (typeof result === 'string') report(result)
                else move(at, result)
              } else if (chosen && style && !box?.pinned && !saving && e.key.startsWith('Arrow')) {
                e.preventDefault()
                const step = e.shiftKey ? 10 : 1
                changeLayout(moveSelection(style, [block], e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0,
                  e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0))
              }
            }}>
            {curved ? <CurvedText box={box} text={text}/> : box && text ? copyText(box,text) : text || <span className="empty-line" aria-label={uiText("Пустая рамка")}/>}
        </span>
        {chosen && style && !saving && !brush && <GridMove layout={style} text={slide.text} block={block} change={changeLayout}
          move={e => { if (text) drag.begin(e, at, style) }}/>}
      </span>
    </>
  }

  return <section className="studio-stage grid-stage" aria-label={uiText("Разбивка слайдов")}>
    <div className="grid-head">
      <div className="canvas-toolbar" data-idle={!tools}>
        {tools}
        {layout && index != null && material.kind === 'song' && <button type="button" className="button fit-frame"
          aria-label={uiText("Рамка по тексту")} title={uiText("Вернуть автоматическую ширину и высоту")} disabled={saving}
          onClick={() => record({ section: selected.section, material: {
            ...selected, ...editObject(material, index, { sizing: 'auto' }),
          } })}>
          <Scaling size={16}/><span>{uiText("По тексту")}</span>
        </button>}
      </div>
      <GridZoom viewport={viewport}/>
    </div>
    <div className="grid-scroll" ref={viewport} {...drag.handlers}>
      {drag.overlay}
      <div className="grid-track" data-brush={!!brush} onClickCapture={e => {
        if (drag.suppressClick.current && e.detail) {
          e.stopPropagation()
          e.preventDefault()
        } else selection.capture(e)
      }}>
        {slides.map((s, i) => {
          const look = dressed?.get(s.id)
          const slide = look ?? (marker?.slide === i ? marker.target : i === active && material !== s ? { ...s, ...material } : s)
          return <div key={s.id} style={colors.get(s.id)} data-destination={marker?.slide === i}>
            <GridFrame brush={brush} preview={!!look || marker?.slide === i} hall={hall?.get(s.id)}
              section={<SectionMenu slides={slides} at={i} marked={selection.ids.has(s.id) || i === active ? new Set([...selection.ids, selected.id]) : undefined}
                disabled={saving} choose={ops.section}/>}
              split={s.kind === 'song' && !saving && s.text.trim() ? () => ops.split(i) : undefined} similar={history.similar} slide={slide} number={i} changed={changes.has(s.id)} current={active === i}
              marked={selection.ids.has(s.id)} first={!i || s.section !== slides[i - 1].section}
              choose={point => { go(s); clear(s.id, point) }} render={(frame, text, block) => render(frame, i, text, block)}/>
            {s.kind === 'song' && !saving && !brush && <div className="grid-joint" data-current={i === active}>
              <button type="button" title={uiText("Добавить слайд после этого")} aria-label={uiText("Добавить слайд после ") + (i + 1)} disabled={slides.length >= 300}
                onClick={() => add(i)}><Plus size={15}/></button>
              {canMerge(s, slides[i + 1]) && <button type="button" title={uiText("Объединить с соседним слайдом")} aria-label={uiText("Объединить слайды ") + (i + 1) + uiText(" и ") + (i + 2)}
                onClick={() => ops.merge(i)}><FoldHorizontal size={14}/></button>}
            </div>}
          </div>
        })}
      </div>
    </div>
    <div className="canvas-status">
      {!selection.ids.size && <span role="status">{brush ? uiText("Выберите текст для переноса стиля · Esc для отмены") : material.kind !== 'song' ? uiText("Для правки этого слайда выберите «Кадры»") : drag.outside ?
        marker ? uiText("Рамка → слайд ") + (marker.slide + 1) + uiText(" · Esc для отмены") :
          drag.error || uiText("Нет слайда для переноса") : hint || uiText("Тяните рамку за текст · Двойной щелчок — ввод")}</span>}
      {layout && !saving && !selection.ids.size && <GridPosition key={selected.id} layout={layout} change={changeLayout}/>}
      {material.kind === 'song' && !selection.ids.size && <button className="button" type="button" disabled={saving} onClick={auto}>{uiText("Авторазбивка…")}</button>}
      {extras}
    </div>
  </section>
}
