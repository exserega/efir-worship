import type { CSSProperties } from 'react'
import type { InlineStyle, Slide, TextBox, TextRun } from '../protocol'
import { fontFamily } from './fonts'

export type Span = { start: number; end: number }
const keys = ['font', 'size', 'color', 'bold', 'italic', 'underline', 'strike'] as const

function compact(parts: TextRun[]) {
  const result: TextRun[] = []
  for (const run of parts) {
    if (run.start >= run.end || !keys.some(k => run[k] !== undefined)) continue
    const prev = result.at(-1)
    if (prev?.end === run.start && keys.every(k => run[k] === prev[k])) prev.end = run.end
    else result.push({ ...run })
  }
  return result.length ? result : undefined
}

export function sliceRuns(runs: TextRun[] | undefined, start: number, end: number, destination = 0) {
  return (runs ?? []).filter(r => r.end > start && r.start < end).map(r => ({
    ...r, start: Math.max(start, r.start) - start + destination, end: Math.min(end, r.end) - start + destination,
  }))
}

// Сохраняем оформление общего начала и конца, замена слова наследует его первое начертание.
export function rebaseRuns(runs: TextRun[] | undefined, before: string, after: string) {
  if (!runs || before === after) return runs
  let start = 0
  let end = before.length
  let tail = after.length
  while (start < Math.min(end, tail) && before[start] === after[start]) start++
  while (end > start && tail > start && before[end - 1] === after[tail - 1]) { end--; tail-- }
  const at = start === end && start ? start - 1 : start
  const inherit = runs.find(r => r.start <= at && r.end > at)
  return compact([...sliceRuns(runs, 0, start), ...(inherit ? [{ ...inherit, start, end: tail }] : []),
    ...sliceRuns(runs, end, before.length, tail)])
}

export function sections(runs: TextRun[] | undefined, length: number) {
  const result: TextRun[] = []
  let cursor = 0
  for (const run of runs ?? []) {
    if (run.start >= length) break
    if (cursor < run.start) result.push({ start: cursor, end: run.start })
    result.push({ ...run, end: Math.min(length, run.end) })
    cursor = run.end
  }
  if (cursor < length) result.push({ start: cursor, end: length })
  return result
}

export function formatRange(box: TextBox, length: number, span: Span, patch: InlineStyle) {
  const { start, end } = span
  const inside = sections(sliceRuns(box.runs, start, end), end - start)
  return compact([...sliceRuns(box.runs, 0, start),
    ...inside.map(r => ({ ...r, ...patch, start: r.start + start, end: r.end + start })),
    ...sliceRuns(box.runs, end, length, end)])
}

export function clearOverrides(runs: TextRun[] | undefined, patch: InlineStyle) {
  if (!runs || !keys.some(k => k in patch)) return runs
  return compact(runs.map(r => {
    const copy = { ...r }
    for (const key of keys) if (key in patch) delete copy[key]
    return copy
  }))
}

export function runStyle(box: TextBox, part: InlineStyle): CSSProperties {
  const { bold, italic, underline, strike } = { ...box, ...part }
  return {
    fontFamily: part.font ? fontFamily(part.font) : undefined,
    fontSize: part.size ? part.size / box.size + 'em' : undefined,
    color: part.color, fontWeight: bold ? 700 : 400, fontStyle: italic ? 'italic' : 'normal',
    textDecorationLine: [underline && 'underline', strike && 'line-through'].filter(Boolean).join(' ') || 'none',
  }
}

// Акцент вычисляется по текущим словам. Не записываем диапазоны образца в песню.
export function styledRuns(box: TextBox, text: string) {
  const accent = box.line_accent
  if (!accent) return sections(box.runs, text.length)
  const { target, scale, ...style } = accent
  const matches = [...text.matchAll(target === 'word' ? /\S+/g : /[^\n]+/g)]
  const selected = target === 'even' ? matches.filter((_,i) => i%2) :
    target === 'first' ? matches.slice(0,1) : matches.slice(-1)
  let runs = box.runs
  for (const match of selected) {
    const start = match.index
    runs = formatRange({ ...box,runs }, text.length, { start,end:start+match[0].length },
      { ...style, size:box.size*scale/100 })
  }
  return sections(runs,text.length)
}

// Chromium балансирует только первую часть до принудительного переноса.
// Каждая авторская строка получает свой абзац, включая исходный символ перевода.
export function paragraphs(text:string) {
  return [...text.matchAll(/[^\n]*\n|[^\n]+$/g)].map(m => ({start:m.index,end:m.index+m[0].length}))
}

export function writeRuns(node: HTMLElement, text: string, box?: TextBox) {
  if (box?.balanced && text.includes('\n') && !node.isContentEditable) {
    const runs = styledRuns(box,text)
    node.replaceChildren(...paragraphs(text).map(({start,end}) => {
      const row = document.createElement('span')
      row.style.display = 'block'
      writeRuns(row,text.slice(start,end),{ ...box,balanced:false,line_accent:undefined,runs:sliceRuns(runs,start,end) })
      return row
    }))
    return
  }
  if (!box?.runs?.length && !box?.line_accent) { node.textContent = text; return }
  node.replaceChildren(...styledRuns(box, text).map(part => {
    const span = document.createElement('span')
    Object.assign(span.style, runStyle(box, part))
    span.textContent = text.slice(part.start, part.end)
    return span
  }))
}
// Сервер удаляет краевые пробелы основного текста. Сдвигаем интервалы до отправки.
export function alignForSave(slide: Slide): Slide {
  const layout = slide.style?.composition
  const text = slide.text.trim()
  if (!layout?.primary.runs || text === slide.text) return slide
  const offset = slide.text.length - slide.text.trimStart().length
  const runs = compact(sliceRuns(layout.primary.runs, offset, offset + text.length))
  const composition = { ...layout, primary: { ...layout.primary, runs } }
  return { ...slide, text, style: { ...slide.style!, composition } }
}
