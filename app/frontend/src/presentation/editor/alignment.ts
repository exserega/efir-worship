import type { TextBox } from '../../protocol'
import { equalIntervals, type Intervals } from './spacing'

export type Rect = Pick<TextBox, 'x' | 'y' | 'width' | 'height'>
type Axis = 'x' | 'y'
type Line = { value: number; source: 'canvas' | 'object' }
export type Guides = Partial<Record<Axis, Line>>

export function centered(box: Rect, target: Rect, axis: Axis) {
  return axis === 'x'
    ? { x: target.x + (target.width - box.width) / 2 }
    : { y: target.y + (target.height - box.height) / 2 }
}

function alignAxis(axis: Axis, position: number, length: number, delta: number,
  edge: string, references: Rect[], threshold: number) {
  const start = edge.includes(axis === 'x' ? 'w' : 'n')
  const end = edge.includes(axis === 'x' ? 'e' : 's')
  const clamp = (n: number) => Math.min(32768, Math.max(1, n))
  if (edge && !start && !end) return { position, length }
  if (start) {
    const next = clamp(length - delta)
    position += length - next
    length = next
  } else if (end) length = clamp(length + delta)
  else position += delta

  // Края совмещаются с обоими краями, центры — друг с другом.
  let line: Line | undefined
  let shift = 0
  let distance = threshold
  for (const [i, ref] of references.entries()) {
    const origin = ref[axis]
    const size = axis === 'x' ? ref.width : ref.height
    const pairs = edge ? [] : [[position + length / 2, origin + size / 2]]
    for (const point of [origin, origin + size]) {
      if (!end) pairs.push([position, point])
      if (!start) pairs.push([position + length, point])
    }
    for (const [from, to] of pairs) {
      const offset = to - from
      const next = length + (start ? -offset : end ? offset : 0)
      if (Math.abs(offset) >= distance || (edge && (next < 1 || next > 32768))) continue
      distance = Math.abs(offset)
      shift = offset
      line = { value: to, source: i === 0 ? 'canvas' : 'object' }
    }
  }
  if (!end) position += shift
  if (start) length -= shift
  if (end) length += shift
  return { position, length, line }
}

export function alignDrag(layout: { width: number; height: number; primary: Rect; additional: Rect[] }, indices: number[], initial: Rect, edge: string,
  dx: number, dy: number, scaleX: number, scaleY: number, snap: boolean, spacing = false) {
  const references = snap ? [
    { x: 0, y: 0, width: layout.width, height: layout.height },
    ...[layout.primary, ...layout.additional].filter((_, i) => !indices.includes(i)),
  ] : []
  // Зона захвата всегда 5 экранных пикселей при любом масштабе.
  const x = alignAxis('x', initial.x, initial.width, Math.round(dx * scaleX), edge, references, scaleX * 5)
  const y = alignAxis('y', initial.y, initial.height, Math.round(dy * scaleY), edge, references, scaleY * 5)
  const rect = { x: x.position, y: y.position, width: x.length, height: y.length }
  const guides: Guides = { x: x.line, y: y.line }
  const intervals: Intervals[] = []
  if (spacing && !edge && references.length >= 3) {
    for (const axis of ['x', 'y'] as const) {
      const scale = axis === 'x' ? scaleX : scaleY
      const free = initial[axis] + Math.round((axis === 'x' ? dx : dy) * scale)
      const tolerance = guides[axis] ? Math.abs(free - rect[axis]) + .001 : 5 * scale
      const match = equalIntervals(axis, { ...rect, [axis]: free }, references.slice(1), tolerance)
      if (match) {
        if (Math.abs(rect[axis] - match.position) > .001) guides[axis] = undefined
        rect[axis] = match.position
        intervals.push(match)
      }
    }
  }
  return { rect, guides, intervals }
}
