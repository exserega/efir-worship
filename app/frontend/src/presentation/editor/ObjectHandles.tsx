import { uiText } from '../../i18n.ts'
import { alignDrag, type Rect } from './alignment'
import { useRef, useState, type PointerEvent } from 'react'
import { boxBounds } from '../../display/SongCanvas'
import { moveSelection, selectionBounds, toggleIndex } from './selection'
import type { SongLayout, TextBox } from '../../protocol'
import type { Brush } from './useStyleBrush'
import { DragGuides, type Feedback } from './DragGuides'
import { resizeSong } from './songWidth'
import { resizeText } from './textFit'
import { anchorResize, FrameRotation, localDelta } from './FrameRotation'
import { withBoxes } from './songStack'

const handles = ['nw', 'n', 'ne', 'w', 'e', 'sw', 's', 'se']
const directions: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
}

interface Drag {
  id: number
  edge: string
  box: Rect
  layout: SongLayout
  indices: number[]
  moved: boolean
  text: string
  x: number
  y: number
  scaleX: number
  scaleY: number
  resize?: ObjectControls['resize']
  commit: ObjectControls['change']
}


export interface ObjectControls {
  brush?: Brush
  text: string
  song?: boolean
  resize?: (box:TextBox, rect:Rect, edge:string) => TextBox
  fixedSize?: boolean
  fit: () => void
  indices: number[]
  select: (indices: number[]) => void
  // Высоту задаёт текст, как в песне. Слова при смене ширины не меняются.
  autoHeight?: boolean
  labels?: string[]
  change: (layout: SongLayout, group?: object | string, text?: string) => void
}

export function ObjectHandles({ layout, controls, snap }: { layout: SongLayout; controls: ObjectControls; snap: boolean }) {
  const [feedback, show] = useState<Feedback | null>(null)
  const drag = useRef<Drag | null>(null)

  const [marquee, setMarquee] = useState<Rect>()
  const origin = useRef<{ x: number; y: number; initial: number[] } | null>(null)
  const { indices, select, change, brush } = controls
  const source = brush?.layout ?? layout
  const objects = [source.primary, ...source.additional]
  const preview = brush?.target === undefined ? undefined : [layout.primary, ...layout.additional][brush.target]

  function start(event: PointerEvent<HTMLButtonElement>, index: number) {
    if (event.button !== 0 || !event.isPrimary) return
    const node = event.currentTarget
    node.focus({ preventScroll: true })
    if (brush) return
    if (event.shiftKey && !(event.target as HTMLElement).dataset.edge) {
      select(toggleIndex(indices, index))
      return
    }
    const active = indices.includes(index) ? indices : [index]
    select(active)
    if (active.some(i => objects[i].pinned)) return
    const rect = node.parentElement!.getBoundingClientRect()
    node.setPointerCapture(event.pointerId)
    drag.current = {
      id: event.pointerId, edge: (event.target as HTMLElement).dataset.edge ?? '',
      box: active.length > 1 ? selectionBounds(layout, active) : objects[index],
      layout, indices: active, moved: false, text: controls.text,
      resize:controls.resize, commit:change,
      x: event.clientX, y: event.clientY, scaleX: layout.width / rect.width, scaleY: layout.height / rect.height,
    }
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    return {
      x: (event.clientX - bounds.left) * layout.width / bounds.width,
      y: (event.clientY - bounds.top) * layout.height / bounds.height,
    }
  }

  return <div className="canvas-objects"
    onPointerDown={event => {
      if (event.target !== event.currentTarget || !event.isPrimary || event.button !== 0) return
      event.currentTarget.setPointerCapture(event.pointerId)
      origin.current = { ...point(event), initial: event.shiftKey ? indices : [] }
    }}
    onPointerMove={event => {
      const from = origin.current
      if (!from || !event.currentTarget.hasPointerCapture(event.pointerId)) return
      const to = point(event)
      const x = Math.min(from.x, to.x), y = Math.min(from.y, to.y)
      const width = Math.abs(to.x - from.x), height = Math.abs(to.y - from.y)
      setMarquee({ x, y, width, height })
      const hits = new Set(from.initial)
      objects.forEach((box, i) => {
        if (!box.hidden && box.x <= x + width && box.x + box.width >= x && box.y <= y + height && box.y + box.height >= y) hits.add(i)
      })
      select([...hits])
    }}
    onLostPointerCapture={event => {
      if (event.target !== event.currentTarget) return
      origin.current = null
      setMarquee(undefined)
    }}>
    {preview && <div className="brush-outline" style={boxBounds(preview, layout)} />}
    {marquee && <div className="selection-marquee" style={boxBounds(marquee, layout)} />}
    {indices.length > 1 && <div className="selection-outline" style={boxBounds(selectionBounds(layout, indices), layout)} />}
    {objects.map((box, index) => {
      const selected = indices.includes(index)
      return <button type="button" key={index} className="canvas-object" data-object={index} data-frame={index}
        data-rotate-above={controls.resize && objects.some((other,i) => i!==index && !other.hidden &&
          other.y >= box.y && other.y-box.y-box.height < layout.height*.16)}
        style={{ ...boxBounds(box, layout), zIndex: selected && !brush ? 22 : box.layer ?? index,
          height:'calc('+100*box.height/layout.height+'% + var(--frame-extra,0px))',
          visibility: box.hidden ? 'hidden' : undefined, cursor: selected && feedback && drag.current?.resize && drag.current.edge
            ? drag.current.edge+'-resize' : !brush && box.pinned ? 'default' : undefined }}
        aria-label={(controls.labels?.[index] ?? uiText("Текст ") + (index + 1)) + uiText(" на холсте")} aria-pressed={selected}
        onPointerEnter={() => brush?.hover(index)}
        onPointerLeave={() => brush?.hover()}
        onFocus={() => brush?.hover(index)}
        onBlur={() => brush?.hover()}
        onClick={e => {
          if (brush) brush.apply(index)
          else if (!e.detail) select(e.shiftKey ? toggleIndex(indices, index) : [index])
        }}
        onPointerDown={e => start(e, index)}
        onPointerUp={event => {
          const start = drag.current
          if (!start || start.id !== event.pointerId || start.moved) return
          select([index])
        }}
        onLostPointerCapture={() => { drag.current = null; show(null) }}
        onPointerCancel={() => {
          const source = drag.current
          if (source) source.commit(source.layout, source, source.text)
        }}
        onPointerMove={event => {
          const start = drag.current
          if (!start || event.pointerId !== start.id || !event.currentTarget.hasPointerCapture(start.id)) return
          const angle = start.edge ? box.rotation : 0
          const { dx,dy } = localDelta(event.clientX-start.x,event.clientY-start.y,angle)
          if (!start.moved && Math.hypot(dx, dy) < 2) return
          start.moved = true
          const scaling = start.resize && start.edge.length === 2
          const result = alignDrag(start.layout, start.indices, start.box, start.edge, dx, dy,
            start.scaleX, start.scaleY, snap && !event.altKey && !angle && !scaling, true)
          if (scaling) {
            // Сохраняем ход мыши и за границей короткой стороны исходной строки.
            result.rect.width = start.box.width + dx*start.scaleX*(start.edge.includes('w') ? -1 : 1)
            result.rect.height = start.box.height + dy*start.scaleY*(start.edge.includes('n') ? -1 : 1)
          }
          const { x, y, width, height } = result.rect
          if (controls.song && start.edge) {
            const next = resizeSong(start.layout, index, start.text, start.edge, result, event.shiftKey)
            const blocks = [next.layout.primary,...next.layout.additional]
            if (angle) blocks[index]=anchorResize([start.layout.primary,...start.layout.additional][index],blocks[index],start.edge)
            change(angle ? withBoxes(next.layout,blocks) : next.layout, start, next.text)
          } else if (start.edge) {
            const source = start.layout
            const resize = (box: typeof source.primary, text: string) =>
              anchorResize(box, start.resize
                ? start.resize(box,result.rect,start.edge)
                : controls.fixedSize ? {...box,...result.rect,sizing:undefined}
                : resizeText(box, result.rect, start.edge, text, source.width), start.edge)
            const resized = index === 0 ? resize(source.primary, controls.text) :
              resize(source.additional[index - 1], source.additional[index - 1].text)
            result.rect = resized
            if (Math.abs(resized.width - width) > .001) result.guides.x = undefined
            if (resized.height !== height || resized.y !== y) result.guides.y = undefined
            // Пересчитываем от исходного выделения, даже если примерка уже
            // сузила рамку вслед за текстом во время этого движения.
            const commit = start.resize ? start.commit : change
            commit(index === 0 ? { ...source, primary: resized }
              : { ...source, additional: source.additional.map((row, i) => index === i + 1 ? { ...row, ...resized } : row) }, start)
          } else change(moveSelection(start.layout, start.indices, x - start.box.x, y - start.box.y), start)
          show(result)
        }}
        onKeyDown={event => {
          if (brush) return
          const delta = directions[event.key]
          if (!delta) return
          event.preventDefault()
          const step = event.shiftKey ? 10 : 1
          const active = selected ? indices : [index]
          select(active)
          if (active.some(i => objects[i].pinned)) return
          change(moveSelection(layout, active, delta[0] * step, delta[1] * step))
        }}>
        {!brush && !box.pinned && selected && indices.length===1 && <FrameRotation box={box}
          change={(rotation,id) => change(withBoxes(layout,objects.map((b,i) => i===index ? { ...b,rotation } : b)),id)}/>}
        {!brush && !box.pinned && selected && indices.length === 1 && handles.filter(edge => !(controls.song || controls.autoHeight) || (edge !== 'n' && edge !== 's')).map(edge => <span key={edge} data-edge={edge}
          title={controls.resize ? (edge.length===2 ? uiText("Масштаб текста") : uiText("Размер области")) :
            controls.song && (edge === 'e' || edge === 'w') ? uiText("Ширина текста · Shift сохраняет переносы строк") : undefined}
          style={{ cursor: edge + '-resize' }} />)}
      </button>
    })}
    {feedback && <DragGuides feedback={feedback} layout={layout}/>}
  </div>
}
