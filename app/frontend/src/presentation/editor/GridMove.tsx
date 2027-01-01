import { uiText } from '../../i18n.ts'
import { useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { alignDrag } from './alignment'
import { DragGuides, type Feedback } from './DragGuides'
import { resizeSong } from './songWidth'
import type { SongLayout } from '../../protocol'

const labels = {
  w: uiText("Левый край рамки"), e: uiText("Правый край рамки"),
  nw: uiText("Верхний левый угол"), ne: uiText("Верхний правый угол"),
  sw: uiText("Нижний левый угол"), se: uiText("Нижний правый угол"),
}

interface Props {
  layout: SongLayout
  block: number
  move: (e: PointerEvent<HTMLElement>) => void
  text: string
  change: (layout: SongLayout, group?: object, text?: string) => void
}

export function GridMove({ layout, block, text, change, move: transfer }: Props) {
  const start = useRef<{ layout: SongLayout; x: number; y: number; scale: number; edge: string; text: string; frame: Element } | null>(null)
  const [feedback, show] = useState<Feedback | null>(null)
  const box = block ? layout.additional[block - 1] : layout.primary
  if (box.hidden || box.pinned) return null
  function down(e: PointerEvent<HTMLButtonElement>) {
    if (e.button || !e.isPrimary) return
    const frame = e.currentTarget.closest('.song-canvas')!
    start.current = { layout, text, x: e.clientX, y: e.clientY, frame,
      scale: layout.width / frame.getBoundingClientRect().width, edge: e.currentTarget.dataset.edge ?? '' }
    e.currentTarget.setPointerCapture(e.pointerId)
    e.stopPropagation()
  }

  function move(e: PointerEvent<HTMLButtonElement>) {
    const origin = start.current
    if (!origin || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const dx = e.clientX - origin.x, dy = e.clientY - origin.y
    const { layout: initial, scale, edge } = origin
    if (!dx && !dy) {
      if (layout !== initial) change(initial, origin, origin.text)
      show(null)
      return
    }
    const from = block ? initial.additional[block - 1] : initial.primary
    const result = alignDrag(initial, [block], from, edge, dx, dy, scale, scale, edge.length === 1 && !e.altKey, true)
    const next = resizeSong(initial, block, origin.text, edge, result, e.shiftKey)
    change(next.layout, origin, next.text)
    show(result)
  }

  const drag = {
    onPointerDown: down, onPointerMove: move, onPointerUp: move,
    onPointerCancel() {
      const origin = start.current
      if (origin) change(origin.layout, origin, origin.text)
    },
    onLostPointerCapture() { start.current = null; show(null) },
  }
  return <>
    {!!(block ? layout.additional[block - 1].text : text) && (['w', 'e', 'nw', 'ne', 'sw', 'se'] as const).map(edge => <button key={edge} data-edge={edge}
      className={edge.length === 1 ? 'grid-width' : 'grid-corner'} style={{ cursor: edge + '-resize' }} type="button"
      aria-label={labels[edge]}
      title={edge.length === 1 ? uiText("Ширина текста · Shift сохраняет переносы строк") : uiText("Масштаб текста")} {...drag}
      onKeyDown={e => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        const delta = e.key === 'ArrowRight' ? 10 : -10
        const result = alignDrag(layout, [block], box, edge, delta, 0, 1, 1, false)
        const next = resizeSong(layout, block, text, edge, result, e.shiftKey)
        change(next.layout, undefined, next.text)
      }}/>)}
    {(['top','bottom'] as const).map(side => <span key={side} className="grid-border" data-side={side}
      title={uiText("Перетащить весь блок")} onPointerDown={transfer}/>)}
    {feedback && start.current && createPortal(<div className="canvas-objects grid-guides">
      <DragGuides feedback={feedback} layout={layout}/>
    </div>, start.current.frame)}
  </>
}
