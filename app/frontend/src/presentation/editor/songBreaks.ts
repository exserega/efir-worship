import { closingQuote, uiText } from '../../i18n.ts'
import { gap, headingNumber, section, songLines, songRows, verseName } from './songHeading.ts'

const ccli = /^(?:CCLI\s+(?:Song|License)\b|For use solely with the SongSelect)/i
function songCredits(text:string) {
  if (!/CCLI|SongSelect/i.test(text)) return {lyrics:text}
  const lyrics:string[] = [], parts:string[] = []
  let from = 0, paragraph = 0, hasHeading = false
  let credit: {start:number; marker:number} | undefined
  function finish(end:number) {
    if (!credit) return
    let {start} = credit
    // Без разделов и пустых строк весь текст мог попасть в сведения об авторах.
    if (end === text.length && !from && gap.test(text.slice(0,start))) start = credit.marker
    lyrics.push(text.slice(from,start))
    parts.push(text.slice(start,end).trim())
    credit = undefined
    from = end
  }
  for (const line of songLines(text)) {
    const value = line.text.trim()
    if (gap.test(value)) {
      hasHeading = false
      paragraph = -1
      continue
    }
    if (paragraph < 0) paragraph = line.start
    if (!credit && ccli.test(value)) {
      credit = {start:hasHeading ? line.start : paragraph, marker:line.start}
    } else if (section(value)) {
      finish(line.start)
      hasHeading = true
    }
  }
  finish(text.length)
  if (!parts.length) return {lyrics:text}
  lyrics.push(text.slice(from))
  return {lyrics:lyrics.join(''), credits:{
    section:uiText("Авторы и лицензия"), text:parts.join('\n\n'), disabled:true, repeat:'',
  }}
}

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
  const {lyrics,credits} = agape ? {lyrics:input} : songCredits(input)
  const lines: Line[] = []
  const known = new Map<string, Line[]>()
  let section = fallback
  let pending = false
  let played = false
  let current: Line[] = []
  let hard = false
  let pairs = 0
  let error = ''
  let verses = 0
  let apart = false
  let marked = false
  const compact = new Set<string>()
  // «1 Куплет» и «Куплет 1» ссылаются на одни слова, подпись берём из каждого заголовка.
  const name = () => section.toLowerCase().replace(/^(\d+|[ivx]+) (.+)$/, '$2 $1')
  function finish() {
    const key = name()
    if (pending) {
      const repeat = known.get(key)
      if (repeat) {
        if (lines.length + repeat.length > 3000) error = uiText("Разделите текст на несколько песен")
        else lines.push(...repeat.map(line => ({ ...line, section })))
      } else if (!agape && !played && !instrumental.test(section)) error = uiText("Добавьте текст раздела «") + section + closingQuote
    } else if (current.length) known.set(key, current)
    current = []
    played = false
  }
  const rows = songRows(lyrics, agape)
  const unmarked = !agape && !rows.some(row => row.kind === 'heading' && headingNumber(row.name) !== null)
  for (const row of rows) {
    if (row.kind === 'chords') { played ||= pending; continue }
    if (row.kind === 'break' || (row.kind === 'line' && /^[-—]$/.test(row.text))) {
      hard = apart = true
      continue
    }
    if (row.kind === 'heading') {
      finish()
      section = row.name
      const n = headingNumber(section)
      if (n !== null) verses = Math.max(verses, n || 1)
      pending = marked = true
      apart = false
      continue
    }
    // Пустая строка отличает ссылку на припев от новой редакции его слов.
    if (!agape && marked && apart) {
      const key = name(), words = known.get(key)
      const again = words && words[0].text !== row.text && headingNumber(section) === null && (unmarked || compact.has(key))
      if (pending ? again : unmarked) {
        finish()
        section = verseName(++verses)
        marked = false
      }
    } else if (pending && !known.has(name())) compact.add(name())
    if (!marked && !verses) verses = 1
    pending = apart = false
    const line = { text: row.text, section, start: !current.length, hard, pair: pairs++ }
    lines.push(line)
    current.push(line)
    hard = false
    if (lines.length > 3000) return { lines: [], pairs: 0, error: uiText("Разделите текст на несколько песен") }
  }
  finish()
  return { lines, pairs, error, credits }
}

// Сведения о переводчике дополняют слайд с авторами песни.
export function allCredits(own: ReturnType<typeof parseSong>['credits'], translation: string) {
  const other = songCredits(translation).credits
  if (!own || !other) return own ?? other
  return own.text.includes(other.text) ? own : {...own, text:own.text + '\n\n' + other.text}
}

export function translated(text: string) {
  return songRows(songCredits(text).lyrics).flatMap(row => {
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
