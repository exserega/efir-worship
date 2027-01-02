import { english, serverTemplates } from './i18n/en.ts'

export const languageKey = 'efir-ui-language'
export type Language = 'ru' | 'en'

// People with these Windows languages usually read Russian. Everyone else starts in English.
const russianFirst = ['ru', 'be', 'kk', 'ky', 'tg', 'uz']

function initialLanguage(): Language {
  if (typeof window === 'undefined') return 'ru'
  const query = new URLSearchParams(location.search).get('lang')
  if (query === 'en' || query === 'ru') return query
  try {
    const saved = localStorage.getItem(languageKey)
    if (saved === 'en' || saved === 'ru') return saved
  } catch { /* A blocked storage only loses the remembered choice. */ }
  return russianFirst.includes(navigator.language.slice(0, 2).toLowerCase()) ? 'ru' : 'en'
}

export const language = initialLanguage()
export const uiLocale = language === 'en' ? 'en-US' : 'ru-RU'
export const openingQuote = language === 'en' ? '“' : '«'
export const closingQuote = language === 'en' ? '”' : '»'
export const numberSign = language === 'en' ? '#' : '№'
export const numberLabel = language === 'en' ? '#' : '№ '

/** Часы на экранах: 14:05:09 по-русски, 2:05:09 PM по-английски. */
export function clockLabel(time: number) {
  return new Date(time).toLocaleTimeString(uiLocale,
    { hour: language === 'en' ? 'numeric' : '2-digit', minute: '2-digit', second: '2-digit' })
}

export function decimal(value: number, digits: number) {
  const fixed = value.toFixed(digits)
  return language === 'en' ? fixed : fixed.replace('.', ',')
}

const plural = new Intl.PluralRules(uiLocale)
export function countLabel(value: number, one: string, few: string, many = few) {
  const form = plural.select(value)
  return value + ' ' + (form === 'one' ? one : form === 'few' ? few : many)
}

// Translate only interface copy. Never scan rendered text or rewrite imported content.
export function uiText(source: string, sense?: string): string {
  if (language !== 'en') return source
  const key = source.trim()
  const specific = sense && key + '|' + sense
  const entry = specific && Object.hasOwn(english, specific) ? specific : key
  if (!Object.hasOwn(english, entry)) return source
  return source.replace(key, () => english[entry])
}

const messages = serverTemplates.map(([source, translation, translateValue]) => {
  const parts = source.split('{}').map(part => part.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'))
  return { pattern: new RegExp('^' + parts.join('(.*?)') + '$', 's'), translation, translateValue }
})

export function serverText(message: string): string {
  if (language !== 'en') return message
  const fixed = uiText(message)
  if (fixed !== message) return fixed
  for (const { pattern, translation, translateValue } of messages) {
    const match = pattern.exec(message)
    if (!match) continue
    if (translateValue) match[translateValue] = uiText(match[translateValue])
    let index = 0
    return translation.replace(/\{\}/g, () => match[++index])
  }
  return message
}

// Module-level menus and keyboard labels are built once, so switch at a clean page boundary.
export function changeLanguage(next: Language) {
  if (language === next) return
  const message = language === 'ru'
    ? 'Switch to English and reload the desk? Save your edits first. Microphone capture may stop.'
    : 'Переключить пульт на русский и перезагрузить страницу? Сохраните правки. Микрофон может остановиться.'
  if (!window.confirm(message)) return
  const url = new URL(location.href)
  try {
    localStorage.setItem(languageKey, next)
    url.searchParams.delete('lang')
  } catch {
    url.searchParams.set('lang', next)
  }
  location.replace(url.href)
}
