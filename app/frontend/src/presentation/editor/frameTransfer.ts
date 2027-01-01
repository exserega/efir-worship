import { uiText } from '../../i18n.ts'
import type { Slide, SongLayout, TextBox } from '../../protocol'
import { fitText } from './textFit'
import { withBoxes } from './songStack'
import type { Point } from './gridDrop'

export type BlockAt = { slide: number; block: number }
export type Placement = BlockAt & { target: Slide }
const clamp = (value: number, limit: number) => Math.max(0, Math.min(value, limit))
const gap = 12

// Блоки в соседней колонке не участвуют. Для вставки в стопку оставляем
// свободные интервалы и сдвигаем только рамки на пути новой.
export function makeRoom(layout: SongLayout, added: TextBox, ignore = -1) {
  const boxes = [layout.primary, ...layout.additional]
  const column = boxes.map((box, index) => ({ box, index }))
    .filter(({ box, index }) => index !== ignore && !box.hidden &&
      box.x < added.x + added.width && added.x < box.x + box.width)
    .sort((a, b) => a.box.y - b.box.y)
  const middle = added.y + added.height / 2
  const split = column.findIndex(({ box }) => box.y + box.height / 2 >= middle)
  const at = split < 0 ? column.length : split
  const above = column.slice(0, at).reverse(), below = column.slice(at)
  const space = (items: typeof column) => items.reduce((sum, { box }) => sum + box.height + gap, 0)
  const min = space(above), max = layout.height - added.height - space(below)
  if (max < min) return
  added.y = Math.min(max, Math.max(min, added.y))
  for (const side of [above, below]) {
    let limit = added.y + (side === below ? added.height + gap : -gap)
    for (const { box, index } of side) {
      const y = side === below ? Math.max(box.y, limit) : Math.min(box.y, limit - box.height)
      if (y === box.y) break
      if (box.pinned) return
      boxes[index] = { ...box, y }
      limit = y + (side === below ? box.height + gap : -gap)
    }
  }
  return withBoxes(layout, boxes)
}

export function placeFrame(source: Slide, block: number, target: Slide, slide: number, point: Point): Placement | string {
  if (source.reprise && source.reprise === target.reprise) return uiText("Сначала отделите связанный повтор")
  const origin = source.style?.composition
  const layout = target.style?.composition
  const box = block ? origin?.additional[block - 1] : origin?.primary
  const text = block ? origin?.additional[block - 1]?.text : source.text
  if (!box || box.pinned || !text || !layout || target.kind !== 'song') return uiText("Нужен слайд песни с рамками")
  if (box.width > layout.width || box.height > layout.height) return uiText("Рамка не помещается на слайде")
  const added = { ...box, text, layer: undefined, x: clamp(point.x * layout.width - box.width / 2, layout.width - box.width),
    y: clamp(point.y * layout.height - box.height / 2, layout.height - box.height) }
  const reuse = !target.text && !layout.primary.pinned
  if (!reuse && layout.additional.length >= 20) return uiText("На слайде уже 20 дополнительных рамок")
  const adjusted = makeRoom(layout, added, reuse ? 0 : -1)
  if (!adjusted) return uiText("Нет места для рамки. Переместите её в сторону")
  const { text: _, ...primary } = added
  const composition = reuse ? { ...adjusted, primary } : { ...adjusted, additional: [...adjusted.additional, added] }
  return { slide, block: reuse ? 0 : composition.additional.length,
    target: { ...target, text: reuse ? text : target.text, reprise: undefined, style: { ...target.style!, composition } } }
}

export function removeFrame(slide: Slide, block: number): Slide {
  const layout = slide.style!.composition!
  const composition = block ? { ...layout, additional: layout.additional.filter((_, i) => i !== block - 1) } :
    { ...layout, primary: fitText({ ...layout.primary, runs: undefined, sizing: 'auto' }, '', layout.width) }
  return { ...slide, text: block ? slide.text : '', reprise: undefined, style: { ...slide.style!, composition } }
}
