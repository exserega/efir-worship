import type { BlockAt } from './frameTransfer'

export type Point = { x: number; y: number }

function contains(r: DOMRect, p: Point) {
  return p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom
}

// До указателя границу может пересечь край длинной строки. Ищем соседа
// в том же ряду или столбце, без перехода с конца ряда в начало следующего.
export function crossedEdge(area: DOMRect, ink: DOMRect, dx: number, dy: number) {
  const x = dx < 0 ? Math.min(0, ink.left + dx - area.left) : Math.max(0, ink.right + dx - area.right)
  const y = dy < 0 ? Math.min(0, ink.top + dy - area.top) : Math.max(0, ink.bottom + dy - area.bottom)
  if (Math.abs(x) <= 1 && Math.abs(y) <= 1) return
  return Math.abs(x) > Math.abs(y) ? { x: Math.sign(x), y: 0 } : { x: 0, y: Math.sign(y) }
}

export function gridDrop(view: HTMLElement, from: BlockAt, direction: Point, pointer: Point, center: Point) {
  if (!contains(view.getBoundingClientRect(), pointer)) return
  const cards = [...view.querySelectorAll<HTMLElement>('[data-card]')]
  const source = cards[from.slide].getBoundingClientRect()
  const under = document.elementFromPoint(pointer.x, pointer.y)?.closest<HTMLElement>('[data-card]')
  let card = under && view.contains(under) && under !== cards[from.slide] ? under : undefined
  if (!card) {
    let nearest = Infinity
    for (const candidate of cards) {
      const r = candidate.getBoundingClientRect()
      const dx = r.left - source.left, dy = r.top - source.top
      const along = dx * direction.x + dy * direction.y
      const cross = dx * direction.y - dy * direction.x
      if (Math.abs(cross) > 2 || along <= 0 || along >= nearest) continue
      card = candidate
      nearest = along
    }
  }
  if (!card) return
  const canvas = card.querySelector('.song-canvas')?.getBoundingClientRect()
  if (!canvas) return
  const x = (center.x - canvas.left) / canvas.width
  const y = (center.y - canvas.top) / canvas.height
  return { slide: Number(card.dataset.card), point: { x, y } }
}
