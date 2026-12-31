import type { Slide } from '../../protocol'
import { titleFrom } from './songEdit'
import { editObject } from './songObjects'

export interface Match { slide: string; block: number; start: number; end: number }

function escaped(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// «Е» и «ё» считаем одной буквой, как в поиске пульта.
export function searcher(query: string) {
  if (!query) return
  return new RegExp(escaped(query).replace(/[её]/giu, '[её]').replace(/[ \u00a0]+/gu, '[ \\u00a0]+'), 'giu')
}

export function textsOf(slide: Slide) {
  return [slide.text, ...(slide.style?.composition?.additional ?? []).map(box => box.field ? '' : box.text)]
}

export function findAll(slides: Slide[], query: string): Match[] {
  const pattern = searcher(query)
  if (!pattern) return []
  return slides.flatMap(slide => textsOf(slide).flatMap((text, block) =>
    [...text.matchAll(pattern)].map(m => ({ slide: slide.id, block, start: m.index, end: m.index + m[0].length }))))
}

// Слово в начале строки остаётся с заглавной буквы.
function likeCase(found: string, value: string) {
  const first = found[0]
  const capital = first !== first.toLowerCase()
  return capital && value ? value[0].toUpperCase() + value.slice(1) : value
}

// Меняем по одному блоку, чтобы сохранить начертания слов и подогнать каждую рамку.
export function withTexts(slide: Slide, change: (text: string, block: number) => string): Slide {
  let result = slide
  textsOf(slide).forEach((text, block) => {
    const next = change(text, block)
    if (next === text) return
    result = result.style?.composition ? { ...result, ...editObject(result, block, { text: next }) } : { ...result, text: next }
  })
  if (result.text !== slide.text && slide.title === titleFrom(slide.text)) result = { ...result, title: titleFrom(result.text) || slide.title }
  return result
}

export function replaceAll(slides: Slide[], scope: Set<string>, query: string, value: string) {
  const pattern = searcher(query)
  if (!pattern) return slides
  return slides.map(slide => !scope.has(slide.id) ? slide :
    withTexts(slide, text => text.replace(pattern, found => likeCase(found, value)).slice(0, 1600)))
}
