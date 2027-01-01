import { english } from './i18n/en.ts'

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

// Translate only interface copy. Never scan rendered text or rewrite imported content.
export function uiText(source: string): string {
  if (language !== 'en') return source
  const key = source.trim()
  if (!Object.hasOwn(english, key)) return source
  return source.replace(key, () => english[key])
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
