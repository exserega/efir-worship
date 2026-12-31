import { songBounds } from './reflowSong'
import { clearOverrides } from '../../display/textRuns'
import type { Slide, SongLayout, TextBox } from '../../protocol'
import { adaptLayout } from './songStack'
import { newLayout } from './songObjects'
import { fitText } from './textFit'

export interface Change {
  before: Slide
  after: Slide
}
export type Changes = Map<string, Change>

export function boxes(layout: SongLayout): TextBox[] {
  return [layout.primary, ...layout.additional.map(({ text: _, field: _field, ...box }) => box)]
}

export function typography(box: TextBox) {
  const { x, y, width, height, sizing, layer, hidden, pinned, runs, ...style } = box
  return { ...style, effects: style.effects ?? undefined, italic: style.italic, underline: style.underline,
    strike: style.strike, opacity: style.opacity, entrance: style.entrance, rotation:style.rotation,
    motion_seconds:style.motion_seconds, motion_loop:style.motion_loop, perspective_angle:style.perspective_angle,
    line_accent:style.line_accent }
}

export function styleSlide(slide: Slide, source: SongLayout, index: number | 'all' | 'matching', position: boolean, formatting: boolean, adaptive: boolean) {
  const target = slide.style?.composition
  if (!target || slide.kind !== 'song') return null
  if (position && (source.width !== target.width || source.height !== target.height)) return null
  const fitGroup = position && adaptive && typeof index !== 'number'
  const from = boxes(source)
  const to = boxes(target)
  if (index === 'all' && to.length !== from.length) return null
  if (typeof index === 'number' && !to[index]) return null
  const result = to.map((box, i) => {
    if (!from[i] || (typeof index === 'number' && i !== index)) return box
    if (fitGroup && box.pinned) return box
    // Автоматическая рамка образца не снимает ручное ограничение ширины перевода.
    const sample = fitGroup && box.sizing === 'wrap' && from[i].sizing === 'auto'
      ? { ...from[i], width: box.width, sizing: box.sizing } : from[i]
    if (!formatting) {
      const { x, y, width, height, rotation } = sample
      return { ...box, x, y, width, height, rotation, sizing: fitGroup ? sample.sizing : undefined }
    }
    const next = position ? { ...sample, runs: box.runs, layer: box.layer, hidden: box.hidden, pinned: box.pinned, effects: from[i].effects ?? undefined } : { ...box, ...typography(from[i]) }
    return fitGroup ? next : fitText(next, i ? target.additional[i - 1].text : slide.text, target.width)
  })
  const composition = {
    ...target, primary: result[0],
    additional: target.additional.map((box, i) => ({ ...result[i + 1], text: box.text })),
  }
  return { ...slide, style: { ...slide.style!, composition: fitGroup ? adaptLayout(slide, composition, source) : composition } }
}

// Даже если рамки уже чуть пересекались, перенос может закрыть целую строку.
export function increasesOverlap(before: SongLayout, after: SongLayout) {
  const original = boxes(before)
  function covered(a: TextBox, b: TextBox) {
    const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
    const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
    return Math.max(width, 0) * Math.max(height, 0) / Math.min(a.width * a.height, b.width * b.height)
  }
  return boxes(after).some((a, i, items) => items.some((b, j) =>
    i < j && covered(a, b) > covered(original[i], original[j]) + .001))
}

// Сравнение с ответом сервера должно учитывать значения, а не порядок ключей JSON.
export function sameSlide(a?: Slide, b?: Slide) {
  const ordered = (_: string, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).sort(([x], [y]) => x.localeCompare(y)))
  }
  return JSON.stringify(a, ordered) === JSON.stringify(b, ordered)
}

// Для ручной разбивки без song_id ограничиваемся соседними слайдами песни.
export function songScope(slides: Slide[], selected: Slide) {
  const { first, last } = songBounds(slides, slides.indexOf(selected))
  return (slide: Slide, i: number) => slide.kind === 'song' && slide.song_id === selected.song_id &&
    (!!selected.song_id || (i >= first && i <= last))
}

export function applySongFont(slides: Slide[], selected: Slide, font: string) {
  const belongs = songScope(slides, selected)
  function set<T extends TextBox>(box: T, text: string, width: number): T {
    if (box.font === font && !box.runs?.some(run => run.font)) return box
    return fitText({ ...box, font, runs: clearOverrides(box.runs, { font }) }, text, width)
  }
  return slides.map((slide, i) => {
    if (!belongs(slide, i)) return slide
    const style = slide.style ?? { theme: 'original', align: 'center', scale: 'normal' }
    // Старый широкий макет рисует фиксированный шрифт. Для смены нужен его текстовый блок.
    const layout = style.composition ?? (style.layout === 'lyrics_1920x720' ? newLayout(style, slide.text) : null)
    if (!layout) {
      if (style.body_format?.font) {
        return {...slide, style:{...style, body_format:{...style.body_format, font}}}
      }
      return style.font === font ? slide : { ...slide, style: { ...style, font } }
    }
    const primary = set(layout.primary, slide.text, layout.width)
    const additional = layout.additional.map(box => set(box, box.text, layout.width))
    if (primary === layout.primary && additional.every((b, j) => b === layout.additional[j])) return slide
    return { ...slide, style: { ...style, composition: { ...layout, primary, additional } } }
  })
}
