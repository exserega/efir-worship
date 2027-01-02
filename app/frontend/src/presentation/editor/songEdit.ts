import { uiText } from '../../i18n.ts'
import { sliceRuns } from '../../display/textRuns'
import type { Slide, TextBox } from '../../protocol'
import { join, rows } from './reflowSong'
import { editObject } from './songObjects'
import { editorFrame, retainSpacing } from './songStack'
import { songScope } from './songStyles'
import { fitText } from './textFit'

export type Pair = { slides: Slide[]; active: string }
const linked = uiText("Слайд связан с построчным переводом. Измените фразы в окне «Языки песни».")

export function songOf(slides: Slide[], selected: Slide) {
  return selected.kind === 'song' ? slides.filter(songScope(slides, selected)) : [selected]
}

export function titleFrom(text: string) {
  return text.trim().split('\n')[0].trim().slice(0, 100)
}

// Название из первой строки обновляем вместе со словами. Своё название сохраняем.
function retitled(slide: Slide, text: string) {
  return !slide.title.trim() || slide.title === titleFrom(slide.text) ? titleFrom(text) || slide.title : slide.title
}

type Part = ReturnType<typeof join>

function rebuilt(slide: Slide, main: Part, others: Part[]): Slide {
  const layout = slide.style?.composition
  const next = { ...slide, text: main.text, title: retitled(slide, main.text), reprise: undefined }
  if (!layout) return next
  const primary = fitText({ ...layout.primary, runs: main.runs }, main.text, layout.width)
  const additional = layout.additional.map((box, i) =>
    fitText({ ...box, ...others[i] }, others[i].text, layout.width))
  return { ...next, style: { ...slide.style!, composition: retainSpacing(layout, { ...layout, primary, additional }) } }
}

// Метка, горячая клавиша и действия показа остаются на исходном слайде.
export function fresh(slide: Slide): Slide {
  return { ...slide, id: crypto.randomUUID(), reprise: undefined, hotkey: undefined, actions: undefined, label: undefined }
}

export function middle(text: string) {
  const lines = text.split('\n')
  if (lines.length > 1) return lines.slice(0, Math.ceil(lines.length / 2)).join('\n').length
  const half = text.length / 2
  const gaps = [...text.matchAll(/\s+/g)].map(m => m.index)
  return gaps.sort((a, b) => Math.abs(a - half) - Math.abs(b - half))[0] ?? 0
}

function cut(text: string, box: TextBox | undefined, from: number, to: number): Part {
  const value = text.slice(from, to)
  const start = from + value.length - value.trimStart().length
  const end = Math.max(start, from + value.trimEnd().length)
  const runs = sliceRuns(box?.runs, start, end)
  return { text: text.slice(start, end), runs: runs.length ? runs : undefined }
}

// Построчный перевод делим вместе с оригиналом. Остальные блоки остаются на первом слайде.
export function splitSlide(slides: Slide[], at: number, offset = middle(slides[at].text), blank = false): Pair | string {
  const slide = slides[at].kind === 'song' ? editorFrame(slides[at]) : slides[at]
  if (slide.languages) return linked
  if (slides.length >= 300) return uiText("В презентации уже 300 слайдов")
  const layout = slide.style?.composition
  const first = cut(slide.text, layout?.primary, 0, offset)
  const second = cut(slide.text, layout?.primary, offset, slide.text.length)
  if (!blank && (!first.text || !second.text)) return uiText("Одну короткую строку делить не нужно")
  const count = (text: string) => text ? text.split('\n').length : 0
  const kept = count(first.text)
  // Внутри одной строки перевод делить не по чему. Он целиком остаётся на первом слайде.
  const gap = slide.text.slice(slide.text.indexOf(first.text) + first.text.length, slide.text.length - slide.text.slice(offset).trimStart().length)
  const whole = !first.text || !second.text || !gap.includes('\n')
  const parts = (layout?.additional ?? []).map(box => {
    const pairs = rows(box.text, box.runs)
    const empty = { text: '', runs: undefined }
    const all = { text: box.text, runs: box.runs }
    if (whole || pairs.length !== kept + count(second.text) || box.hidden) return first.text ? [all, empty] : [empty, all]
    return [join(pairs.slice(0, kept)), join(pairs.slice(kept))]
  })
  const before = rebuilt(slide, first, parts.map(p => p[0]))
  const after = fresh(rebuilt({ ...slide, title: '' }, second, parts.map(p => p[1])))
  if (!after.title) after.title = slide.title
  return { slides: [...slides.slice(0, at), before, after, ...slides.slice(at + 1)], active: after.id }
}

export function canMerge(a?: Slide, b?: Slide) {
  return !!a && !!b && a.kind === 'song' && b.kind === 'song' && a.song_id === b.song_id && !a.languages && !b.languages
}

export function mergeSlides(slides: Slide[], at: number): Pair | string {
  const first = editorFrame(slides[at]), second = slides[at + 1] && editorFrame(slides[at + 1])
  if (!canMerge(first, second)) return first.languages || second?.languages ? linked : uiText("Объединять можно соседние слайды одной песни")
  const layout = first.style?.composition, other = second.style?.composition
  function glue(a: string, x: TextBox | undefined, b: string, y: TextBox | undefined) {
    return join([...a ? rows(a, x?.runs) : [], ...b ? rows(b, y?.runs) : []])
  }
  const main = glue(first.text, layout?.primary, second.text, other?.primary)
  const boxes = (layout?.additional ?? []).map((box, i) => {
    const pair = other?.additional[i]
    return glue(box.text, box, pair?.text ?? '', pair)
  })
  if ([main, ...boxes].some(p => p.text.length > 1600)) return uiText("После объединения текст будет длиннее 1600 символов")
  const lost = other?.additional.slice(boxes.length).some(box => box.text.trim())
  if (lost) return uiText("На втором слайде больше текстовых блоков. Перенесите их вручную")
  const result = rebuilt(first, main, boxes)
  return { slides: [...slides.slice(0, at), result, ...slides.slice(at + 2)], active: result.id }
}

// Новый слайд продолжает песню. Рамки и шрифты берём у соседнего, слова не копируем.
export function insertAfter(slides: Slide[], at: number): Pair | string {
  if (slides.length >= 300) return uiText("В презентации уже 300 слайдов")
  let previous = at
  while (previous >= 0 && slides[previous].disabled) previous--
  const source = editorFrame(slides[at])
  const base = { ...fresh(source), title: '', reference: '', languages: undefined, disabled: false,
    section: slides[previous]?.section ?? uiText("Куплет 1"),
    style: source.style && { ...source.style, feeds: undefined } }
  const empty = { text: '', runs: undefined }
  const slide = rebuilt(base, empty, (source.style?.composition?.additional ?? []).map(() => empty))
  return { slides: [...slides.slice(0, at + 1), slide, ...slides.slice(at + 1)], active: slide.id }
}

// Каждый абзац вставленного текста становится отдельным слайдом.
export function insertTexts(slides: Slide[], at: number, texts: string[]): Pair | string {
  let next = slides, active = ''
  for (const [i, text] of texts.entries()) {
    const pair = insertAfter(next, at + i)
    if (typeof pair === 'string') return pair
    const slide = pair.slides[at + i + 1]
    active ||= slide.id
    const filled = { ...slide, title: titleFrom(text), ...(slide.style?.composition ? editObject(slide, 0, { text }) : { text }) }
    next = pair.slides.map(s => s === slide ? filled : s)
  }
  return { slides: next, active }
}

// Цвет раздела берём у такого же раздела песни. Без него пульт подберёт цвет по названию.
export function setSection(slides: Slide[], ids: Set<string>, name: string) {
  const section = name.trim().slice(0, 100)
  if (!section) return slides
  const sample = slides.find(s => s.section === section && !ids.has(s.id) && s.style?.section_color)
  const next = slides.map(slide => {
    if (!ids.has(slide.id) || slide.section === section) return slide
    return { ...slide, section, style: slide.style && { ...slide.style, section_color: sample?.style?.section_color } }
  })
  return next.some((s, i) => s !== slides[i]) ? next : slides
}

export function groupAt(slides: Slide[], at: number) {
  let first = at, last = at
  const same = (s?: Slide) => s?.section === slides[at].section
  while (same(slides[first - 1])) first--
  while (same(slides[last + 1])) last++
  return slides.slice(first, last + 1)
}
