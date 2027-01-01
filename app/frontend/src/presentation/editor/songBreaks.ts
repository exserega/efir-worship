import { uiText } from '../../i18n.ts'
import { songRows } from './songHeading'

export const defaultSongLines = 2

interface Line {
  text: string
  pair: number
  section: string
  start: boolean
  hard: boolean
}

// Инструментальные части без слов не требуют пустого кадра.
const instrumental = /^(?:\d+ |[IVX]+ )?(?:интро|вступление|проигрыш|соло|инстр|инструментал|вставка|пауза|интерлюдия|аутро|intro|outro|solo|instrumental|interlude|break|кіріспе|програш|вступ)(?: |$)/iu

// Непустые строки перевода связаны с исходными до изменения границ кадров.
export function parseSong(input: string, fallback: string, agape = false) {
  const lines: Line[] = []
  const known = new Map<string, Line[]>()
  let section = fallback
  let pending = false
  let current: Line[] = []
  let hard = false
  let pairs = 0
  let error = ''
  function finish() {
    // «1 Куплет» и «Куплет 1» ссылаются на одни слова, подпись берём из каждого заголовка.
    const key = section.toLowerCase().replace(/^(\d+|[ivx]+) (.+)$/, '$2 $1')
    if (pending) {
      const repeat = known.get(key)
      if (repeat) {
        if (lines.length + repeat.length > 3000) error = uiText("Разделите текст на несколько песен")
        else lines.push(...repeat.map(line => ({ ...line, section })))
      } else if (!agape && !instrumental.test(section)) error = uiText("Добавьте текст раздела «") + section + '»'
    } else if (current.length) known.set(key, current)
    current = []
  }
  for (const row of songRows(input, agape)) {
    if (row.kind === 'chords') continue
    if (row.kind === 'break' || (row.kind === 'line' && /^[-—]$/.test(row.text))) {
      hard = true
      continue
    }
    if (row.kind === 'heading') {
      finish()
      section = row.name
      pending = true
      continue
    }
    pending = false
    const line = { text: row.text, section, start: !current.length, hard, pair: pairs++ }
    lines.push(line)
    current.push(line)
    hard = false
    if (lines.length > 3000) return { lines: [], pairs: 0, error: uiText("Разделите текст на несколько песен") }
  }
  finish()
  return { lines, pairs, error }
}

export function translated(text: string) {
  return songRows(text).flatMap(row => {
    if (row.kind !== 'line') return []
    return [/^[-—]$/.test(row.text) ? '' : row.text.replace(/\s*\|\s*/g, '\n')]
  })
}

// Название берём по исходной строке раздела. При переносе меняется граница,
// но оба кадра сохраняют названия, даже если правят заголовок в исходном тексте.
export interface Cut {
  start: number
  heading: number
}

export function automatic(lines: Line[], count: number) {
  const cuts: Cut[] = []
  lines.forEach((row, index) => {
    if (row.start || row.hard || index - cuts[cuts.length - 1].start >= count) {
      cuts.push({ start: index, heading: index })
    }
  })
  return cuts
}

// Не склеиваем строфы и не оставляем одну строку в конце длинной строфы.
// Пять строк дают 3 + 2, шесть — 3 + 3, семь — 4 + 3.
export function byStanza(lines: Line[]) {
  const cuts: Cut[] = []
  let start = 0
  while (start < lines.length) {
    let end = start + 1
    while (end < lines.length && !lines[end].start && !lines[end].hard) end++
    for (let pages = Math.ceil((end - start) / 4); pages > 0; pages--) {
      cuts.push({start, heading:start})
      start += Math.ceil((end - start) / pages)
    }
  }
  return cuts
}

export function pieces(lines: Line[], cuts: Cut[], second: string[], end = lines.length) {
  return cuts.map(({ start, heading }, i) => {
    const rows = lines.slice(start, cuts[i + 1]?.start ?? end)
    return {
      start, heading, end: start + rows.length, section: lines[heading].section,
      signature: rows.map(row => row.pair).join(','),
      text: rows.map(line => line.text).join('\n'),
      translation: rows.map(line => second[line.pair]).filter(Boolean).join('\n'),
    }
  })
}

export type Move = number | 'merge'

// Одинаковая пара границ для подсказки и записи в историю.
// Если отдали последнюю строку, остаётся один кадр с названием получателя.
export function adjustPair(upper: Cut, lower: Cut & { end: number }, move: Move): Cut[] {
  const first = { start: upper.start, heading: upper.heading }
  if (move === 'merge' || lower.start + move >= lower.end) return [first]
  const start = lower.start + move
  if (start <= upper.start) return [{ start: upper.start, heading: lower.heading }]
  return [first, { start, heading: lower.heading }]
}
