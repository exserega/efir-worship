import type { Slide, TextBox, TextRun } from '../../protocol'
import { sliceRuns } from '../../display/textRuns'
import { fitText } from './textFit'
import { editorFrame } from './songStack'

export function songBounds(slides: Slide[], at: number) {
  let first = at, last = at
  const belongs = (row?: Slide) => row?.kind === 'song' && row.song_id === slides[at].song_id
  while (belongs(slides[first - 1])) first--
  while (belongs(slides[last + 1])) last++
  return { first, last }
}

export function rows(text: string, runs?: TextRun[]) {
  let offset = 0
  return text.split('\n').map(value => {
    const start = offset
    offset += value.length + 1
    return { value, runs: sliceRuns(runs, start, offset - 1) }
  })
}

export function join(lines: ReturnType<typeof rows>) {
  let offset = 0
  const runs = lines.flatMap(line => {
    const start = offset
    offset += line.value.length + 1
    return sliceRuns(line.runs, 0, line.value.length, start)
  })
  return { text: lines.map(l => l.value).join('\n'), runs: runs.length ? runs : undefined }
}

// Размер авторастущей рамки зависит от слов. Сравниваем её опорную точку.
function shape(box: TextBox) {
  const { runs, x, y, width, height, sizing, ...style } = box
  if (!sizing) return { ...style, x, y, width, height }
  const anchorX = { left: 0, center: .5, right: 1 }[box.align]
  const anchorY = { top: 0, center: .5, bottom: 1 }[box.vertical]
  return { ...style, sizing, x: Math.round(x + width * anchorX), y: Math.round(y + height * anchorY),
    width: sizing === 'wrap' ? width : undefined }
}

function signature(s: Slide) {
  const { composition, ...style } = s.style ?? {}
  return JSON.stringify([s.section, s.reference, style, !!s.reprise, composition?.width, composition?.height,
    composition && shape(composition.primary), composition?.additional.map(({ text, ...box }) => shape(box))])
}

type Row = { slide: Slide; index: number; line: ReturnType<typeof rows>[number]; pair?: ReturnType<typeof rows>[number] }

export function reflowSong(slides: Slide[], first: number, last: number, count: number, paired: boolean) {
  const result: Slide[] = []
  const protectedAt: number[] = []
  const used = new Set<string>()
  const linked = new Map<string, Slide[]>()
  const outside = new Set(slides.filter((_, i) => i < first || i > last).map(s => s.reprise).filter(Boolean))
  let pending: Row[] = []
  let group = ''

  function flush() {
    if (!pending.length) return
    const base = pending[0].slide
    const source = editorFrame(base).style?.composition
    const main = join(pending.map(r => r.line))
    const text = main.text
    const id = used.has(base.id) ? crypto.randomUUID() : base.id
    used.add(id)
    const title = base.title === base.text.split('\n')[0].slice(0, 100) ?
      text.split('\n')[0].trim().slice(0, 100) || base.title : base.title
    if (pending.every(r => r.slide === base) && text === base.text) {
      result.push(base)
      pending = []
      return
    }
    const slide: Slide = { ...base, id, title, text, reprise: undefined, ...(id === base.id ? {} : { hotkey: undefined, actions: undefined }) }
    if (source) {
      const primary = fitText({ ...source.primary, runs: main.runs }, text, source.width)
      const additional = source.additional.map(box => {
        const pair = join(pending.map(r => r.pair!))
        return fitText({ ...box, ...pair }, pair.text, source.width)
      })
      slide.style = { ...base.style!, composition: { ...source, primary, additional } }
    }
    if (base.reprise) {
      const key = JSON.stringify(pending.map(r => [r.slide.reprise, r.index, r.line.value, r.pair?.value]))
      const list = linked.get(key) ?? []
      list.push(slide)
      linked.set(key, list)
    }
    result.push(slide)
    pending = []
  }

  for (let i = first; i <= last; i++) {
    const slide = slides[i]
    const layout = slide.style?.composition
    const lines = rows(slide.text, layout?.primary.runs)
    const other = layout?.additional[0]
    const pairs = other && rows(other.text, other.runs)
    // Нет надёжного сопоставления — оставляем оригинал целиком, включая ID и скрытые блоки.
    if (lines.some(l => !l.value.trim()) || (other && (!paired || layout!.additional.length > 1 ||
        pairs?.length !== lines.length || other.hidden)) || (slide.reprise && outside.has(slide.reprise))) {
      flush()
      protectedAt.push(i + 1)
      result.push(slide)
      continue
    }
    const next = signature(editorFrame(slide))
    if (next !== group || (slide.reprise && pending.some(r => r.slide.reprise === slide.reprise))) flush()
    group = next
    lines.forEach((line, index) => {
      pending.push({ slide, index, line, pair: pairs?.[index] })
      if (pending.length === count) flush()
    })
  }
  flush()
  for (const list of linked.values()) {
    if (list.length < 2) continue
    const id = crypto.randomUUID()
    for (const s of list) s.reprise = id
  }
  return { result, protectedAt }
}
