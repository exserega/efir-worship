import vocabulary from '../../../backend/english_lyrics.json' with { type: 'json' }

// Keep apostrophes inside words. Do not infer "we're" from "were", "I'll" from
// "ill", or expand possessives and ambiguous 'd / 's endings.
export const lyricWord = /\p{L}+(?:['’ʼ‘]\p{L}+)*/gu
const expansions = new Map(Object.entries(vocabulary.contractions))
const splits = new Set(vocabulary.splitWords)

export function expandWord(token: string) {
  const key = token.toLowerCase().replace(/[’ʼ‘]/gu, "'")
  return expansions.get(key)?.split(' ') ?? key.split("'")
}

// The streaming recognizer can emit one word in two pieces. Only join
// known boundaries (e.g. "to morrow"), not arbitrary adjacent words.
export function heardWords(text: string) {
  const raw = text.normalize('NFC').toLowerCase().match(lyricWord) ?? []
  const result: {word: string; first: boolean}[] = []
  for (let i = 0; i < raw.length; i++) {
    let token = raw[i]
    if (i + 1 < raw.length && splits.has(token + ' ' + raw[i + 1])) token += raw[++i]
    expandWord(token).forEach((word, index) => result.push({word, first:index === 0}))
  }
  return result
}

// Try each sung vowel as a single OR double letter. Keep real spellings and
// never choose between two plausible readings. At most eight lookups per word.
export function englishVowels(word: string, known: (value: string) => boolean) {
  if (!/^[a-z]+$/.test(word) || !/([aeiouy])\1{2}/.test(word) || known(word)) return word
  let options = ['']
  let offset = 0
  for (const run of word.matchAll(/([aeiouy])\1{2,}/g)) {
    if (options.length >= 8) return word
    const prefix = word.slice(offset, run.index) + run[1]
    options = options.flatMap(start => [start + prefix, start + prefix + run[1]])
    offset = run.index + run[0].length
  }
  const matches = options.map(start => start + word.slice(offset)).filter(known)
  return matches.length === 1 ? matches[0] : word
}

// Only a repeated short prefix followed by the complete word can be a refrain.
// Different spellings of that prefix are hints, never exact evidence.
export function englishRefrain(a: string, b: string, word: string) {
  if (!/^[a-z]{5,}$/.test(word)) return
  const fold = (part: string) => part.replace(/([aeiouy])\1+/g, '$1').replace(/ow$/, 'o')
  const prefix = fold(a)
  if (/^[a-z]{2,4}$/.test(prefix) && prefix === fold(b) && fold(word).startsWith(prefix))
    return prefix + ' ' + word
}
