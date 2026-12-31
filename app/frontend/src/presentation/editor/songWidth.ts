import type { SongLayout } from '../../protocol'
import type { Feedback } from './DragGuides'
import { fitText, resizeText } from './textFit'
import { retainSpacing, withBoxes } from './songStack'

// Пересчитываем от начала жеста. Замена одиночного переноса одним пробелом
// сохраняет индексы форматированных фрагментов и оставляет абзацы на месте.
export function resizeSong(layout: SongLayout, index: number, primary: string, edge: string, feedback: Feedback, keepBreaks: boolean) {
  const { rect } = feedback
  const items = [layout.primary, ...layout.additional]
  const box = items[index]
  const original = index ? layout.additional[index - 1].text : primary
  if (edge.length === 2) {
    const scaled = resizeText(box, rect, edge, original, layout.width)
    if (Math.abs(scaled.width - rect.width) > .001) feedback.guides.x = undefined
    if (scaled.height !== rect.height || scaled.y !== rect.y) feedback.guides.y = undefined
    items[index] = scaled
    return { layout: withBoxes(layout, items), text: primary }
  }
  // Не даём увести ручку за границу и потерять её на маленькой карточке.
  const left = rect.x !== box.x
  const fixed = left ? box.x + box.width : box.x
  const width = Math.max(36, Math.min(rect.width, left ? fixed : layout.width - fixed))
  if (Math.abs(width - rect.width) > .001) feedback.guides.x = undefined
  if (Math.abs(width - box.width) < .001) return { layout, text: primary }
  const x = left ? fixed - width : fixed
  const text = !keepBreaks && width > box.width + 1
    ? original.replace(/(?<=[^\n])\n(?=[^\n])/g, ' ') : original
  items[index] = fitText({ ...box, sizing: 'wrap', width, x }, text, layout.width)
  const next = withBoxes(layout, items)
  if (index) next.additional[index - 1].text = text
  const fitted = retainSpacing(layout, next)
  return { layout: fitted, text: index ? primary : text }
}
