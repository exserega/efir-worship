import type { Rect } from './alignment'

type Axis = 'x' | 'y'
export interface Intervals {
  axis: Axis
  cross: number
  starts: [number, number]
  length: number
  position: number
}

// Три блока должны лежать на одной прямой. Иначе показывать расстояния между
// столбцами разных языков как промежутки одного ряда было бы ошибкой.
export function equalIntervals(axis: Axis, moving: Rect, neighbors: Rect[], tolerance: number) {
  const cross = axis === 'x' ? 'y' : 'x'
  const length = axis === 'x' ? 'width' : 'height'
  const breadth = axis === 'x' ? 'height' : 'width'
  const end = (box: Rect) => box[axis] + box[length]
  const far = (box: Rect) => box[cross] + box[breadth]
  const candidates = neighbors.filter(box => box[cross] < far(moving) && moving[cross] < far(box))
  let best: Intervals | undefined

  function consider(position: number, a: Rect, b: Rect) {
    const distance = Math.abs(position - moving[axis])
    if (distance >= tolerance) return
    const first = Math.max(moving[cross], a[cross], b[cross])
    const last = Math.min(far(moving), far(a), far(b))
    if (first >= last) return
    const center = (first + last) / 2
    const row = [a, b, { ...moving, [axis]: position }].sort((u, v) => u[axis] - v[axis])
    const gap = row[1][axis] - end(row[0])
    if (gap < 1 || Math.abs(gap - (row[2][axis] - end(row[1]))) > .001) return
    if (candidates.some(box => box !== a && box !== b && box[cross] < center && far(box) > center &&
      box[axis] < end(row[2]) && end(box) > row[0][axis])) return
    tolerance = distance
    best = { axis, position, cross: center, starts: [end(row[0]), end(row[1])], length: gap }
  }

  for (const a of candidates) {
    for (const b of candidates) {
      const gap = b[axis] - end(a)
      if (gap < 1) continue
      consider(end(a) + (gap - moving[length]) / 2, a, b)
      consider(end(b) + gap, a, b)
      consider(a[axis] - gap - moving[length], a, b)
    }
  }
  return best
}
