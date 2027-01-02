import { closingQuote, uiText } from '../i18n.ts'
import { canvasPoint } from './editor/textFrames'
import type { Point } from './editor/gridDrop'
import type { Span } from '../display/textRuns'
import { CanvasEntry, type EntryPoint } from './editor/CanvasEntry'
import { useOverflow } from './editor/useOverflow'
import { TriangleAlert, Frame, Magnet, Maximize, Minus, Plus, Scaling } from 'lucide-react'
import { useImperativeHandle, useRef, useState, type Ref } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { SlideContent } from '../display/SlideContent'
import type { Material, SongLayout } from '../protocol'
import { ObjectHandles, type ObjectControls } from './editor/ObjectHandles'
import { slideDimensions } from './editor/songObjects'
import { useFrameBounds } from './editor/FrameRotation'
import { HallPicture, type Hall } from './editor/hallBackdrop'

type TextTarget = number | 'title' | 'reference'

const zoomLevels = [50, 75, 100, 125, 150, 200]

export function EditorCanvas({ frames, backdrop, hint, free, range, excerpt, material, changeText, controls, disabled, remember, startEntry, tools, clear, hall, extras }: {
  // Тема передаёт общий список рамок текста и фигур, свой фон примерки и подсказку.
  frames?: SongLayout
  backdrop?: ReactNode
  hint?: string
  hall?: Hall
  extras: ReactNode
  range: (span?: Span) => void
  excerpt?: string
  free?: () => void
  tools?: ReactNode
  clear?: (point?: Point) => void
  startEntry: Ref<(index: number) => void>
  material: Material
  changeText: (text: string, index: TextTarget) => void
  controls?: ObjectControls
  disabled: boolean
  remember: (restore: () => void) => void
}) {
  const canvas = useRef<HTMLDivElement>(null)
  const [snap, setSnap] = useState(true)
  const [zoom, setZoom] = useState(100)
  const [guides, setGuides] = useState(false)
  const { width, height } = slideDimensions(material)
  const level = zoomLevels.indexOf(zoom)

  const [entry, setEntry] = useState<{ index: TextTarget; point: EntryPoint | null; offset?: number; selectAll?: boolean } | null>(null)
  useImperativeHandle(startEntry, () => index => setEntry({ index, point: null, selectAll: true }), [])
  const warning = useOverflow(canvas, material, zoom)
  useFrameBounds(canvas, [material,entry,zoom])
  function edit(point: EntryPoint | null = null, index: TextTarget = controls?.indices[0] ?? 0) {
    if (disabled) return
    const frame = typeof index === 'number' && index > 0 ? frames?.additional[index - 1] : undefined
    if (frame && 'kind' in frame && frame.kind !== 'caption') return
    if (typeof index === 'number') controls?.select([index])
    setEntry({ index, point })
  }

  function editable(text: string, index: TextTarget) {
    if (entry?.index !== index) {
      if (index === 'title') return text || uiText("Название слайда")
      if (typeof index === 'number' && material.style?.composition) return undefined
      return text || (material.style?.composition ? '' : uiText("Текст слайда"))
    }
    const layout = material.style?.composition
    const box = typeof index === 'number' && layout ? (index ? layout.additional[index - 1] : layout.primary) : undefined
    return <CanvasEntry box={box} range={box ? range : undefined} key={index} text={text} point={entry.point} offset={entry.offset} disabled={disabled} selectAll={entry.selectAll}
      maxLength={index === 'title' ? 100 : index === 'reference' ? 120 : layout && Number(index) > layout.additional.length ? 240 : 1600}
      change={value => changeText(value, index)}
      finish={(restore, offset) => {
        setEntry(null)
        if (!restore) remember(() => setEntry({ index, point: null, offset }))
        else requestAnimationFrame(() => {
          const handle = typeof index === 'number' ? canvas.current?.querySelectorAll<HTMLButtonElement>('.canvas-object')[index] : null
          const fallback = canvas.current?.closest('.studio-stage')?.querySelector<HTMLButtonElement>('.canvas-toolbar button')
          const target = handle ?? fallback
          target?.focus({ preventScroll: true })
        })
      }} />
  }

  return <section className="studio-stage" aria-label={uiText("Предпросмотр слайда")}>
    <div className="canvas-toolbar" data-idle={!!tools && controls?.indices.length === 0 && !clear}>
      {tools}
      {free && <button className="button" type="button" disabled={disabled} onClick={free}>{uiText("Свободная компоновка…")}</button>}
      {!tools && <button className="button" type="button" disabled={disabled} onClick={() => edit()}>{uiText("Ввод текста")}</button>}
      {controls && !controls.fixedSize && controls.indices.length === 1 && <button type="button" className="button fit-frame"
        title={uiText("Подогнать рамку по тексту и менять её при вводе")} aria-label={uiText("Рамка по тексту")} onClick={controls.fit}>
        <Scaling size={16} /> <span>{uiText("По тексту")}</span>
      </button>}
    </div>
    <div className="canvas-options">
      <button className="button" type="button" aria-pressed={guides} onClick={() => setGuides(!guides)}>
        <Frame size={15} />{uiText(" Поля")}
      </button>
      {controls && <button type="button" className="button snap-toggle" aria-label={uiText("Привязка")}
        title={uiText("Привязка к холсту и объектам. Удерживайте Alt для свободного движения")}
        aria-pressed={snap} onClick={() => setSnap(!snap)}><Magnet size={15} /><span>{uiText("Привязка")}</span></button>}
      <div className="canvas-zoom" aria-label={uiText("Масштаб холста")}>
        <button className="icon-button" type="button" title={uiText("Уменьшить")} aria-label={uiText("Уменьшить")} disabled={level === 0}
          onClick={() => setZoom(zoomLevels[level - 1])}><Minus size={15} /></button>
        <input aria-label={uiText("Масштаб")} type="range" value={level} min={0} max={zoomLevels.length - 1}
          aria-valuetext={zoom + '%'} onChange={e => setZoom(zoomLevels[e.currentTarget.valueAsNumber])} />
        <output aria-label={uiText("Текущий масштаб")}>{zoom}%</output>
        <button className="icon-button" type="button" title={uiText("Увеличить")} aria-label={uiText("Увеличить")} disabled={level === zoomLevels.length - 1}
          onClick={() => setZoom(zoomLevels[level + 1])}><Plus size={15} /></button>
        <button className="icon-button" type="button" title={uiText("Вписать холст")} aria-label={uiText("Вписать холст")} onClick={() => setZoom(100)}><Maximize size={14} /></button>
      </div>
    </div>
    <div className="canvas-viewport" data-brush={!!controls?.brush} onPointerDown={event => {
      if (event.button !== 0 || event.shiftKey || !event.isPrimary) return
      const node = event.target as HTMLElement
      if (node.closest('.canvas-object, .canvas-entry')) return
      if (node.closest('.canvas-scroll') && !(node.classList.contains('canvas-scroll') &&
        (event.nativeEvent.offsetX >= node.clientWidth || event.nativeEvent.offsetY >= node.clientHeight))) {
        if (clear) clear(canvasPoint(node, event.clientX, event.clientY))
        else controls?.select([])
      }
    }}>
      <div className="canvas-scroll">
        <div ref={canvas} className={'studio-canvas' + (hall || backdrop ? ' has-background' : '')} data-guides={guides} style={{ '--canvas-zoom': zoom / 100, '--canvas-ratio': width / height } as CSSProperties}
          onDoubleClick={e => {
            const node = e.target as HTMLElement
            const point = { x: e.clientX, y: e.clientY }
            if (controls?.brush || node.closest('[data-edge]')) return
            if (node.closest('h2, .slide-name')) edit(point, 'title')
            else if (node.closest('.slide-reference')) edit(point, 'reference')
            else if (!controls || node.closest('.canvas-object')) edit(point)
          }}
          onKeyDown={e => {
            if (!controls?.brush && e.key === 'Enter' && (e.target as HTMLElement).matches('.canvas-object')) {
              e.preventDefault()
              edit(null, [...e.currentTarget.querySelectorAll('.canvas-object')].indexOf(e.target as Element))
            }
          }}>
          {backdrop ?? <HallPicture hall={hall}/>}
          <SlideContent material={material} renderText={editable}
            renderLabel={field => {
              const target = entry && typeof entry.index === 'string' ? entry.index : field
              return editable(material[target], target)
            }} />
          {controls && material.style?.composition && <ObjectHandles layout={frames ?? material.style.composition}
            controls={controls} snap={snap} />}
        </div>
      </div>
    </div>
    <div className="canvas-status">
      {warning && <strong role="status"><TriangleAlert size={14}/>{warning}</strong>}
      {excerpt ? <button type="button" className="range-note" onClick={() => range()} title={uiText("Вернуться к оформлению блока")}>{uiText("Выделено «")}{excerpt.slice(0, 34)}{excerpt.length > 34 ? '…' : ''}{closingQuote}　×</button> :
      <span className="canvas-keys">{controls?.brush ? uiText("Щёлкните по тексту, чтобы применить стиль　 Esc · отмена") :
        entry ? uiText("Ввод текста · Esc для завершения") : hint ? hint : material.kind === 'song' ? uiText("Двойной щелчок · ввод текста　 Alt · без привязки") :
          controls ? uiText("Shift · выбор нескольких　 Alt · без привязки") : uiText("Предпросмотр зала")}</span>}
      <span>{width} × {height}</span>
      {extras}</div>
  </section>
}
