import { englishRefrain, englishVowels, heardWords } from './englishLyrics.ts'
import type { Slide } from '../protocol'
import type { SongHit, SongPosition, SongResults } from '../transport/songs'

export function normalizer(text: string) {
  const cyrillic = /\p{Script=Cyrillic}/u.test(text)
  const latin = text.toLowerCase().match(/\p{L}+/gu)?.some(word =>
    /^[a-z]+$/.test(word) && !/^[acekopxythbm]+$/.test(word))
  return (word: string) => {
    const token = word.normalize('NFC').toLowerCase().replaceAll('ё', 'е')
    if (!cyrillic || (latin && !/\p{Script=Cyrillic}/u.test(token))) return token
    return token.replace(/[acekopxythbm]/g, letter => 'асекорхутнвм'['acekopxythbm'.indexOf(letter)])
  }
}

interface Entry {
  position: SongPosition
  next?: SongPosition
  additional: boolean
  single: boolean
}

interface Occurrence {
  word: string
  entry: Entry
  previous?: Occurrence
  next?: Occurrence
}

export function songWords(text: string) {
  const normalize = normalizer(text)
  return heardWords(text).map(token => normalize(token.word))
}

function tracks(slide: Slide) {
  const lines = new Map<number, string>()
  if (slide.disabled || slide.kind !== 'song') return lines
  const layout = slide.style?.composition
  if (!layout?.primary.hidden && layout?.primary.opacity !== 0) lines.set(0, slide.text)
  layout?.additional.forEach((box, index) => {
    if (!box.field && !box.hidden && box.opacity !== 0) lines.set(index + 1, box.text)
  })
  return lines
}

// Порядок, границы песен и видимые тексты определяют применимость старой подсказки.
export function songPageKey(slides: Slide[]) {
  return slides.map(slide => [slide.id, slide.song_id, slide.section, slide.reference, [...tracks(slide)]])
}

// Как в индексе библиотеки, допускаем одну замену, вставку или потерю буквы.
export function near(a: string, b: string) {
  if (a === b || Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false
  if (a.length < b.length) return near(b, a)
  let i = 0
  while (i < b.length && a[i] === b[i]) i++
  return a.slice(i + 1) === b.slice(a.length === b.length ? i + 1 : i)
}

export type PageResult = SongResults & {
  approximate: boolean
  reason?: 'singing' | 'context' | 'similar' | 'ambiguous'
}

// В пении теряются конечные согласные. Для замены нескольких букв
// требуем общее начало и совпадение гласных после общей части.
function sungWord(source: string, heard: string) {
  if (source === heard || near(source, heard)) return true
  // A missing final consonant in a short sung word needs an exact neighbour.
  if (/^[a-z]+$/.test(source) && /^[a-z]+$/.test(heard)) {
    if (!source.startsWith(heard)) return false
    const ending = source.slice(heard.length)
    if (heard.length === 2 && /^[bcdfghjklmnpqrstvwxyz]$/.test(ending)) return true
    return heard.length >= 4 && /^(?:st|nd|ng|ld|nt|ts|ds)$/.test(ending)
  }
  if (source.length >= 3 && source.slice(0, -1) === heard && /[бвгджзйклмнпрстфхцчшщ]$/u.test(source)) return true
  if (Math.min(source.length, heard.length) < 5 || source.slice(0, 3) !== heard.slice(0, 3)) return false
  let i = 3
  while (i < source.length && source[i] === heard[i]) i++
  if (Math.max(source.length, heard.length) - i > 3) return false
  const vowels = (word: string) => word.slice(i).match(/[аеёиоуыэюя]/gu)?.join('')
  return !!vowels(source) && vowels(source) === vowels(heard)
}

function wordsAfter(token: Occurrence) {
  let count = 0
  for (let next = token.next; next?.entry === token.entry; next = next.next) count++
  return count
}

function shortLink(token: Occurrence) {
  return token.word.length <= 2 && token.previous?.entry === token.entry
}

// Уточнение при повторах. Проверяется и слово до пары, даже когда оно
// распознано неточно. Не перескакиваем через границу песни или дорожки.
function preceding(end: Occurrence, heard: string | undefined) {
  return heard && end.previous?.previous && sungWord(end.previous.previous.word, heard)
}

function sungCandidates(postings: Map<string, Occurrence[]>, query: string[], context?: string) {
  const last = query.at(-1)!
  const before = query.at(-2)
  const candidates = new Map<string, Occurrence>()
  const add = (end: Occurrence) => candidates.set(end.entry.position.slide_id, end)
  if (before) {
    // Проверяем соседей точного слова. Допускаем короткую связку между
    // опорными словами или слияние связки с соседним словом.
    for (const end of postings.get(last) ?? []) {
      const prior = end.previous
      if (!prior) continue
      if (near(prior.word, before) || (last.length >= 4 && sungWord(prior.word, before))) add(end)
    }
    for (const start of postings.get(before) ?? []) {
      const next = start.next
      if (!next) continue
      if (near(next.word, last) || (before.length >= 3 && sungWord(next.word, last)) ||
          (shortLink(start) && start.previous?.word === query.at(-3) && sungWord(next.word, last))) add(next)
      if (!shortLink(next) || !next.next || next.next.entry !== start.entry || before.length < 3) continue
      const tail = last.startsWith(next.word) ? last.slice(next.word.length) : last
      if (last.length >= 3 && (sungWord(next.next.word, last) || sungWord(next.next.word, tail))) add(next.next)
    }
  }
  if (candidates.size === 1) return candidates.values().next().value
  // При одинаковых окончаниях более длинная фраза важнее прошлой позиции.
  const earlier = [...candidates.values()].filter(end => {
    const previous = end.previous
    if (previous && shortLink(previous) && previous.previous?.word === before)
      return preceding(previous, query.at(-3))
    return preceding(end, query.at(-3))
  })
  if (earlier.length === 1) return earlier[0]
  if (context && candidates.has(context)) return candidates.get(context)
}

// Те же ограничения, что в song_index.refrain_key. Варианты написания
// допустимы только для пары повторяющихся слогов перед полным словом.
function refrainKey(a: string, b: string, word: string) {
  if (word.length < 5 || a.length < 2 || b.length < 2 || a.slice(0, 2) !== word.slice(0, 2)) return
  if (/^[a-z]/.test(word)) return englishRefrain(a, b, word)
  const sound = (text: string) => text.replace(/([а-я])\1+/gu, '$1')
    .replace(/й(?=[яюе])/gu, '').replaceAll('е', 'и')
  const syllable = sound(a)
  if (/^[а-я]{2,4}$/u.test(syllable) && syllable === sound(b)) return syllable + ' ' + sound(word)
}

// A singer can split a long word across beats. On the open page we can
// verify both the spelling and its neighbours. Never join a literal two-word
// lyric, cross a slide/track boundary or use a guessed sound as evidence.
function joinSungCompound(heard: string[], postings: Map<string, Occurrence[]>) {
  for (let i = heard.length - 2; i >= 0; i--) {
    const left = heard[i], right = heard[i + 1]
    if (left.length < 3 || right.length < 3 || left.length + right.length < 8) continue
    const joined = left + right
    const locations = postings.get(joined)
    if (!locations || !/^[a-z]+$/.test(joined)) continue
    if (postings.get(left)?.some(token => token.next?.word === right)) continue
    for (const token of locations) {
      let following = token.next
      let after = i + 2
      while (following?.entry === token.entry && following.word === heard[after]) {
        after++
        following = following.next
      }
      if (after !== heard.length) continue
      let previous = token.previous
      let before = i
      while (previous?.entry === token.entry && previous.word === heard[before - 1]) {
        before--
        previous = previous.previous
      }
      if (after - before >= 5) {
        heard.splice(i, 2, joined)
        return
      }
    }
  }
}

export function pageSongIndex(slides: Slide[], presentation: string, title: string) {
  const postings = new Map<string, Occurrence[]>()
  const numbers = new Map<string, number>()
  const refrains = new Map<string, string | null>()
  let previous = new Map<number, Occurrence>()
  slides.forEach((slide, index) => {
    numbers.set(slide.id, index + 1)
    const ends = new Map<number, Occurrence>()
    let singleSlide: boolean | undefined
    for (const [track, text] of tracks(slide)) {
      const tokens = songWords(text)
      if (!tokens.length) continue
      for (let i = 2; i < tokens.length; i++) {
        if (tokens[i-2] !== tokens[i-1]) continue
        const key = refrainKey(tokens[i-2], tokens[i-1], tokens[i])
        if (!key) continue
        const phrase = tokens.slice(i-2, i+1).join(' ')
        if (!refrains.has(key)) refrains.set(key, phrase)
        else if (refrains.get(key) !== phrase) refrains.set(key, null)
      }
      const position = { slide_id:slide.id, number:index + 1, section:slide.reference || slide.section,
        excerpt:text.trim().replace(/\s+/gu, ' ') }
      // Перевод не удлиняет основной текст. Однословная подпись на длинном
      // слайде сама по себе не даёт подсказку.
      singleSlide ??= tokens.length === 1
      const entry: Entry = { position, additional:track > 0, single:singleSlide && tokens.length === 1 }
      let prior = slides[index - 1]?.song_id === slide.song_id ? previous.get(track) : undefined
      if (prior) prior.entry.next = position
      for (const word of tokens) {
        const occurrence: Occurrence = { entry, word, previous:prior }
        if (prior) prior.next = occurrence
        const list = postings.get(word)
        if (list) list.push(occurrence)
        else postings.set(word, [occurrence])
        prior = occurrence
      }
      if (prior) ends.set(track, prior)
    }
    previous = ends
  })

  // В тексте песни гласная может быть двойной по написанию.
  // Сначала сохраняем реальное слово, затем проверяем варианты по индексу.
  function unstretch(word: string) {
    if (/^[a-z]/.test(word)) return englishVowels(word, value => postings.has(value))
    if (postings.has(word)) return word
    const vowels = /([аеёиоуыэюя])\1{2,}/gu
    const shorter = word.replace(vowels, '$1')
    if (shorter === word || postings.has(shorter)) return shorter
    const doubled = word.replace(vowels, '$1$1')
    return postings.has(doubled) ? doubled : shorter
  }

  // Идём от последнего услышанного слова в обратном порядке. Старое начало
  // фразы не мешает сразу перейти к новой строке, в том числе через границу слайда.
  return (text: string, anchor?: string, context?: string): PageResult | undefined => {
    const heard = songWords(text).slice(-16).map(unstretch)
    if (heard.length >= 5) joinSungCompound(heard, postings)
    const query = [...heard]
    if (refrains.size) {
      for (let i = 2; i < heard.length; i++) {
        const key = refrainKey(heard[i-2], heard[i-1], heard[i])
        const phrase = key && refrains.get(key)
        if (phrase) query.splice(i-2, 3, ...phrase.split(' '))
      }
    }
    const last = query.at(-1)
    const before = query.at(-2)
    if (!last) return
    let length = 1
    const matches = new Map<string, Occurrence>()
    for (const end of postings.get(last) ?? []) {
      let count = 1
      let token = end.previous
      while (token && token.word === query[query.length - count - 1]) {
        count++
        token = token.previous
      }
      if (count < length || (count === 1 && !end.entry.single)) continue
      if (count > length) {
        length = count
        matches.clear()
      }
      const id = end.entry.position.slide_id
      if (!matches.has(id)) matches.set(id, end)
    }
    let reason: PageResult['reason']
    const changed = query.slice(-length).filter((word, i) => word !== heard[heard.length - length + i]).length
    let exact = length - changed
    if (changed) reason = 'singing'
    // При пропуске короткого слова может буквально получиться другая
    // строка. Сохраняем точную первой, но даём выбрать обе.
    const alternatives = new Set<string>()
    if (length === 2 && before && before.length >= 3 && last.length >= 3) {
      for (const end of postings.get(last) ?? []) {
        const link = end.previous
        const id = end.entry.position.slide_id
        if (matches.has(id) || !link || link.entry !== end.entry || !shortLink(link) ||
            link.previous?.word !== before) continue
        matches.set(id, end)
        alternatives.add(id)
        reason = 'ambiguous'
      }
    }
    if (length === 2 && matches.size > 1) {
      const earlier = [...matches.values()].filter(end => preceding(end, query.at(-3)))
      const place = earlier.length === 1 ? earlier[0] : !alternatives.size && context && matches.get(context)
      if (place) {
        matches.clear()
        matches.set(place.entry.position.slide_id, place)
        reason = 'context'
      }
    }
    if (!matches.size) {
      const possible = sungCandidates(postings, query, context)
      if (possible && before) {
        matches.set(possible.entry.position.slide_id, possible)
        length = 2
        exact = Number(possible.word === last) + Number(possible.previous?.word === before ||
          (possible.previous && shortLink(possible.previous) && possible.previous.previous?.word === before))
        reason = possible.previous && (near(possible.word, last) || near(possible.previous.word, before))
          ? 'similar' : 'singing'
      } else {
        // Одного окончания недостаточно без уже определённого места или
        // узнаваемого начала той же фразы перед выпавшим коротким словом.
        const continuation = (postings.get(last) ?? []).filter(end => {
          const missing = end.previous
          if (!missing || missing.entry !== end.entry || missing.word.length > 3 || last.length < 4) return false
          if (context && end.entry.position.slide_id === context) return true
          const prior = missing.previous
          if (!prior || prior.entry !== end.entry || !before || !sungWord(prior.word, before)) return false
          const link = prior.previous
          return link && query.length >= 3 && (link.word === query.at(-3) ||
            (shortLink(link) && link.previous?.word === query.at(-3)))
        })
        if (continuation.length !== 1) return
        const end = continuation[0]
        matches.set(end.entry.position.slide_id, end)
        reason = 'context'
      }
    }
    const hits: SongHit[] = Array.from(matches.values(), end => {
      const { position, next, additional } = end.entry
      return {
      ...position, presentation_id:presentation, title, additional, next_slide:next,
      following:next?.excerpt, word_count:length, exact_words:exact, remaining:wordsAfter(end),
    }})
    const from = anchor && numbers.get(anchor)
    if (from) hits.sort((a, b) => Number(alternatives.has(a.slide_id)) - Number(alternatives.has(b.slide_id)) ||
      Math.abs(a.number - from) - Math.abs(b.number - from))
    return { hits, total:hits.length, tied:hits.length, reason, approximate:!!reason }
  }
}
