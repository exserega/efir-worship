import type { Material, SongLayout } from '../../protocol'

export interface Phrase {
  id: string
  sectionId: string
  section: string
  original: string
  texts: Record<string, string>
}

export interface PhrasesV1 {
  sourceHash: string
  revision: number
  phrases: Phrase[]
}

export interface LanguageSlide {
  phrase: Phrase
  source?: Phrase
  origins?: string[]
  sourceHash: string
  revision: number
  pair: string
  variants: Record<string, { text: string; composition: SongLayout }>
}

export const label = (code: string) => code === 'kk' ? 'KZ' : code.toUpperCase()

export function actualPair({ variants, phrase }: LanguageSlide, pair: string) {
  return [pair, ...pair.split('-'), phrase.original].find(key => Object.hasOwn(variants, key))
}

export function withPair<T extends Material>(slide: T, pair: string): T {
  const data = slide.languages
  if (!data) return slide
  const key = actualPair(data, pair)
  if (!key) return slide
  const { text, composition } = data.variants[key]
  return { ...slide, text, style: { ...slide.style, composition } }
}

export function defaultPair(phrases: Phrase[], originalFirst = false) {
  const langs = new Set(phrases.flatMap(p => Object.keys(p.texts)))
  const preferred = originalFirst ? [phrases[0]?.original] : ['ru', 'kk']
  return [...new Set([...preferred, ...langs])].filter(l => langs.has(l)).slice(0, 2).join('-')
}
