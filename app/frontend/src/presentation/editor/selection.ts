import type { SongLayout, TextBox } from '../../protocol'
import type { Rect } from './alignment'

export function toggleIndex(indices: number[], i: number) {
  if (!indices.includes(i)) return [...indices, i]
  return indices.length === 1 ? indices : indices.filter(index => index !== i)
}

export function selectionBounds(layout: SongLayout, indices: number[]): Rect {
  const boxes = [layout.primary, ...layout.additional].filter((_, i) => indices.includes(i))
  const x = Math.min(...boxes.map(box => box.x))
  const y = Math.min(...boxes.map(box => box.y))
  const width = Math.max(...boxes.map(box => box.x + box.width)) - x
  const height = Math.max(...boxes.map(box => box.y + box.height)) - y
  return { x, y, width, height }
}

function transform(layout: SongLayout, indices: number[], patch: (box: TextBox, i: number) => Partial<Rect>): SongLayout {
  function apply<T extends TextBox>(box: T, i: number) {
    return indices.includes(i) ? { ...box, ...patch(box, i) } : box
  }
  return { ...layout, primary: apply(layout.primary, 0), additional: layout.additional.map((box, i) => apply(box, i + 1)) }
}

export function moveSelection(layout: SongLayout, indices: number[], dx: number, dy: number) {
  return transform(layout, indices, box => ({ x: box.x + dx, y: box.y + dy }))
}

export function distribute(layout: SongLayout, indices: number[], axis: 'x' | 'y') {
  if (indices.length < 3) return
  const size = axis === 'x' ? 'width' : 'height'
  const boxes = [layout.primary, ...layout.additional]
  const order = [...indices].sort((a, b) => boxes[a][axis] - boxes[b][axis])
  const first = boxes[order[0]]
  const last = boxes[order[order.length - 1]]
  const total = order.reduce((sum, i) => sum + boxes[i][size], 0)
  const gap = (last[axis] + last[size] - first[axis] - total) / (order.length - 1)
  if (gap < 0) return
  let position = first[axis] + first[size]
  const offsets = new Map<number, number>()
  for (const i of order.slice(1, -1)) {
    position += gap
    offsets.set(i, position)
    position += boxes[i][size]
  }
  return transform(layout, [...offsets.keys()], (_, i) => ({ [axis]: offsets.get(i) }))
}
