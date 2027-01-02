import { closingQuote, uiText } from '../../i18n.ts'
import { gap, headingNumber, lead, refrain, section, songLines, songRows, verseName } from './songHeading.ts'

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

// После пустой строки под проигрышем идёт уже следующий куплет.
const between = /^(?:\d+ |[IVX]+ )?(?:проигрыш|инструментал|инстр|интерлюдия|вставка|пауза|програш|instrumental|interlude|break)(?: |$)/iu

interface Part {
  name: string
  apart: boolean
  played: boolean
  stanzas: string[][]
}

// Раздел начинается заголовком, пустая строка делит его на строфы. У первой части заголовка нет.
function songParts(rows: ReturnType<typeof songRows>) {
  const parts: Part[] = []
  const open = (name: string) => parts.push({name, apart:false, played:false, stanzas:[]})
  open('')
  let inside = false
  for (const row of rows) {
    const part = parts[parts.length-1]
    if (row.kind === 'chords') part.played ||= !part.stanzas.length
    else if (row.kind === 'line' && !/^[-—]$/.test(row.text)) {
      if (!inside) part.stanzas.push([])
      part.stanzas[part.stanzas.length-1].push(row.text)
      inside = true
    } else {
      inside = false
      if (row.kind === 'heading') open(row.name)
      else part.apart ||= !part.stanzas.length
    }
  }
  return parts
}

const words = (text: string): string[] => text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]+/gu) ?? []

// В длинной строке может отличаться одно слово: «О, вернись домой, мой брат».
function sameLine(line: string[], other: string[]) {
  const rest = [...other]
  const shared = line.filter(word => {
    const at = rest.indexOf(word)
    if (at >= 0) rest.splice(at,1)
    return at >= 0
  })
  const length = Math.max(line.length,other.length)
  return shared.length >= length - (length > 4 ? 1 : 0)
}

// Тот же припев записывают с другой запятой, прописными буквами или с новой строкой. Хватает начала строфы.
function alike(stanza: string[], other: string[]) {
  const rows = stanza.slice(0,8).map(words), known = other.slice(0,40).map(words)
  return rows.filter(line => known.some(each => sameLine(line,each))).length*2 >= rows.length
}

const size = (stanzas: string[][]) => stanzas.reduce((sum,rows) => sum+rows.length,0)
// «1 Куплет» и «Куплет 1» ссылаются на одни слова, подпись берём из каждого заголовка.
const sectionKey = (name: string) => name.toLowerCase().replace(/^(\d+|[ivx]+) (.+)$/, '$2 $1')

// Непустые строки перевода связаны с исходными до изменения границ кадров.
export function parseSong(input: string, fallback: string, agape = false) {
  const {lyrics,credits} = agape ? {lyrics:input} : songCredits(input)
  const parts = songParts(songRows(lyrics, agape))
  const tooLong = uiText("Разделите текст на несколько песен")
  if (parts.reduce((sum,part) => sum+size(part.stanzas),0) > 3000) return {lines:[], pairs:0, error:tooLong}
  const unmarked = !agape && parts.every(part => headingNumber(part.name) === null)
  const lines: Line[] = []
  const known = new Map<string, Line[]>(), first = new Map<string, Line[]>()
  const compact = new Set<string>()
  const waiting: {at:number; key:string; name:string}[] = []
  let pairs = 0
  let error = ''
  let verses = Math.min(parts[0].stanzas.length, 1)

  function add(name: string, stanzas: string[][]) {
    const key = sectionKey(name)
    const own = stanzas.flatMap((rows,i) => rows.map((text,j) => ({text, section:name, start:!i && !j, hard:i > 0 && !j, pair:pairs++})))
    if (!own.length) return
    lines.push(...own)
    known.set(key,own)
    if (!first.has(key)) first.set(key,own)
  }

  function repeat(own: Line[], name: string, at = lines.length) {
    if (lines.length + own.length > 3000) error = tooLong
    else lines.splice(at, 0, ...own.map(line => ({...line, section:name})))
  }

  // Сколько строф под заголовком принадлежат припеву. Остальные — куплет без заголовка, ноль означает ссылку на припев.
  function chorusStanzas(i: number) {
    const {name,apart,stanzas} = parts[i], key = sectionKey(name)
    const shared = (other: string[]) => {
      const end = stanzas.findIndex(rows => !alike(rows,other))
      return end < 0 ? stanzas.length : end
    }
    const before = known.get(key)
    const same = before ? shared(before.map(line => line.text)) : 0
    // Пустая строка отличает ссылку на припев от новой редакции его слов.
    if (before && !same && apart && (unmarked || compact.has(key))) return 0
    if (!unmarked) return stanzas.length
    if (same) return same
    const later = parts.slice(i+1).find(part => part.stanzas.length && sectionKey(part.name) === key)
    const again = later ? shared(later.stanzas.flat()) : 0
    const next = parts[i+1]?.name
    if (again || stanzas.length === 1) return again || 1
    // Перед мостом и концовкой стоит скорее вторая половина припева.
    if (next && !refrain.test(next) && !lead.test(next)) return stanzas.length
    // Новый куплет примерно такой же длины, как первый. Лишние строфы перед ним относятся к припеву.
    const verse = size(parts[0].stanzas)
    let own = 1
    if (next && verse) while (own < stanzas.length-1 &&
      Math.abs(size(stanzas.slice(own+1))-verse) < Math.abs(size(stanzas.slice(own))-verse)) own++
    return own
  }

  for (const [i,{name,apart,played,stanzas}] of parts.entries()) {
    if (!i) {
      add(fallback,stanzas)
      continue
    }
    const key = sectionKey(name), number = headingNumber(name)
    if (number !== null) verses = Math.max(verses, number || 1)
    const own = agape || !stanzas.length ? stanzas.length : refrain.test(name) ? chorusStanzas(i) :
      unmarked && apart && between.test(name) ? 0 : stanzas.length
    if (own) {
      if (!apart && !known.has(key)) compact.add(key)
      add(name,stanzas.slice(0,own))
    } else {
      const before = known.get(key)
      // Второй такой же заголовок подряд продолжает первый.
      const doubled = !before && parts[i+1] && sectionKey(parts[i+1].name) === key
      if (before) repeat(before,name)
      else if (!agape && !doubled && !played && !instrumental.test(name)) waiting.push({at:lines.length,key,name})
    }
    if (own < stanzas.length) add(verseName(++verses), stanzas.slice(own))
  }
  // Слова раздела могут стоять и ниже первой ссылки на него. Единственный припев подходит под любое название припева.
  const choruses = Array.from(first.keys()).filter(key => refrain.test(key))
  for (const {at,key,name} of waiting.reverse()) {
    const own = first.get(!first.has(key) && choruses.length === 1 && refrain.test(name) ? choruses[0] : key)
    if (own) repeat(own,name,at)
    else error ||= uiText("Добавьте текст раздела «") + name + closingQuote
  }
  if (lines.length > 3000) return {lines:[], pairs:0, error:tooLong}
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
