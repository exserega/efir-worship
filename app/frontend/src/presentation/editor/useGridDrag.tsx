import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import type { SongLayout } from '../../protocol'
import { alignDrag } from './alignment'
import { DragGuides, type Feedback } from './DragGuides'
import { crossedEdge, gridDrop, type Point } from './gridDrop'
import type { BlockAt, Placement } from './frameTransfer'
import { moveSelection } from './selection'

type Gesture = {
  pointer: number
  from: BlockAt
  layout?: SongLayout
  node: HTMLElement
  frame: HTMLElement
  capture: HTMLElement
  area: DOMRect
  ink: DOMRect
  center: Point
  ghost?: HTMLElement
  x: number
  y: number
  moved: boolean
}
type Preview = { guides?: Feedback; target?: Placement; error?: string; outside?: boolean }

// Пока мышь зажата, меняется только предпросмотр. Запись в историю и применение
// к подобным возможны лишь после выбора между движением и переносом.
export function useGridDrag(view: RefObject<HTMLDivElement | null>, change: (layout: SongLayout) => void,
  place: (from: BlockAt, slide: number, point: Point) => Placement | string,
  transfer: (from: BlockAt, to: Placement) => void) {
  const drag = useRef<Gesture | null>(null)
  const [preview, show] = useState<Preview>()
  const suppressClick = useRef(false)
  const scrolling = useRef(0)

  function cancel() {
    const g = drag.current
    if (!g) return
    cancelAnimationFrame(scrolling.current)
    drag.current = null
    g.ghost?.remove()
    g.node.style.removeProperty('translate')
    delete g.node.dataset.dragging
    if (g.capture.hasPointerCapture(g.pointer)) g.capture.releasePointerCapture(g.pointer)
    show(undefined)
  }
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (!drag.current) return
      if (event.key !== 'Escape') {
        if (event.ctrlKey || event.metaKey) cancel()
        return
      }
      event.preventDefault()
      event.stopPropagation()
      cancel()
    }
    window.addEventListener('keydown', escape, true)
    window.addEventListener('blur', cancel)
    return () => {
      window.removeEventListener('keydown', escape, true)
      window.removeEventListener('blur', cancel)
      drag.current?.ghost?.remove()
      cancelAnimationFrame(scrolling.current)
    }
  }, [])

  function begin(e: PointerEvent<HTMLElement>, from: BlockAt, layout?: SongLayout) {
    if (e.button || !e.isPrimary || e.ctrlKey || e.metaKey || e.shiftKey) return
    const box = from.block ? layout?.additional[from.block - 1] : layout?.primary
    if (box?.pinned) return
    const capture = e.currentTarget
    const frame = capture.closest<HTMLElement>('.song-canvas, .studio-canvas')!
    const node = capture.closest<HTMLElement>('.song-box') ?? capture.closest<HTMLElement>('.grid-text')!
    const range = document.createRange()
    range.selectNodeContents(node.querySelector('.canvas-copy')!)
    const ink = range.getBoundingClientRect()
    const bounds = frame.getBoundingClientRect()
    const rect = node.getBoundingClientRect()
    const center = { x: rect.left + rect.width / 2 - e.clientX, y: rect.top + rect.height / 2 - e.clientY }
    drag.current = { center, pointer: e.pointerId, from, layout, frame, node, capture, ink, area: bounds,
      x: e.clientX - bounds.x, y: e.clientY - bounds.y, moved: false }
    capture.setPointerCapture(e.pointerId)
  }

  function update(e: PointerEvent): Preview | undefined {
    const g = drag.current
    if (!g || g.pointer !== e.pointerId || !view.current) return
    const { layout, from, node, frame } = g
    const area = frame.getBoundingClientRect()
    const dx = e.clientX - area.left - g.x, dy = e.clientY - area.top - g.y
    if (!g.moved && Math.hypot(dx, dy) < 3) return
    suppressClick.current = g.moved = true
    const box = from.block ? layout?.additional[from.block - 1] : layout?.primary
    const scale = layout ? layout.width / area.width : 1
    const guides = layout && box && alignDrag(layout, [from.block], box, '', dx, dy, scale, scale, !e.altKey, true)
    const offsetX = guides && box ? (guides.rect.x - box.x) / scale : dx
    const offsetY = guides && box ? (guides.rect.y - box.y) / scale : dy
    const direction = crossedEdge(g.area, g.ink, offsetX, offsetY)
    if (direction) {
      // Вне холста исходный узел обрезается. Копия в диалоге повторяет его
      // систему координат и не участвует в поиске карточки под мышью.
      if (!g.ghost) {
        const ghost = document.createElement('div')
        ghost.className = 'grid-float'
        ghost.inert = true
        ghost.style.width = area.width + 'px'
        ghost.style.height = area.height + 'px'
        const copy = node.cloneNode(true) as HTMLElement
        copy.style.removeProperty('translate')
        delete copy.dataset.dragging
        copy.querySelectorAll('button, .grid-border').forEach(el => el.remove())
        ghost.append(copy)
        view.current.closest('dialog')!.append(ghost)
        g.ghost = ghost
      }
      g.ghost.style.translate = (e.clientX - g.x) + 'px ' + (e.clientY - g.y) + 'px'
      const destination = gridDrop(view.current, from, direction, { x: e.clientX, y: e.clientY },
        { x: e.clientX + g.center.x, y: e.clientY + g.center.y })
      const target = destination && place(from, destination.slide, destination.point)
      node.style.removeProperty('translate')
      node.dataset.dragging = 'block'
      return typeof target === 'string' ? { outside: true, error: target } : { target, outside: true }
    }
    g.ghost?.remove()
    g.ghost = undefined
    node.style.translate = offsetX + 'px ' + offsetY + 'px'
    node.dataset.dragging = 'move'
    return { guides }
  }

  function track(e: PointerEvent) {
    if (!drag.current || !view.current) return
    cancelAnimationFrame(scrolling.current)
    const result = update(e)
    show(result)
    if (!result?.outside) return
    const viewport = view.current
    const bounds = viewport.getBoundingClientRect()
    const y = e.clientY - bounds.top
    if (y < 0 || y > bounds.height || e.clientX < bounds.left || e.clientX > bounds.right) return
    const speed = y < 32 ? y - 32 : y > bounds.height - 32 ? y - bounds.height + 32 : 0
    if (speed) scrolling.current = requestAnimationFrame(() => {
      if (!drag.current) return
      const before = viewport.scrollTop
      viewport.scrollTop += speed / 2
      if (viewport.scrollTop !== before) track(e)
    })
  }

  function finish(e: PointerEvent) {
    const g = drag.current
    if (!g || g.pointer !== e.pointerId) return
    const result = g.moved ? update(e) : undefined
    cancel()
    if (result?.target) {
      transfer(g.from, result.target)
    } else if (result?.guides && g.layout) {
      const index = g.from.block
      const box = index ? g.layout.additional[index - 1] : g.layout.primary
      const { x, y } = result.guides.rect
      if (x !== box.x || y !== box.y) change(moveSelection(g.layout, [index], x - box.x, y - box.y))
    }
  }

  const current = drag.current
  const overlay = preview?.guides && current?.layout && createPortal(<div className="canvas-objects grid-guides">
    <DragGuides feedback={preview.guides} layout={current.layout}/>
  </div>, current.frame)
  return { begin, overlay, marker: preview?.target, outside: preview?.outside, error: preview?.error, suppressClick,
    handlers: {
      onPointerDownCapture() { suppressClick.current = false },
      onPointerMove: track,
      onPointerUp: finish, onPointerCancel: cancel, onLostPointerCapture: cancel,
    } }
}
