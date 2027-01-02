import { openingQuote, closingQuote, uiText } from '../i18n.ts'
import { api } from './http'

interface Usage { presentation_id: string; title: string; slides: number[] }

export function describeUsage(list: Usage[]) {
  if (!list.length) return ''
  const names = list.slice(0, 3).map(item => openingQuote + item.title + closingQuote + ' ' + item.slides.join(', '))
  if (list.length > 3) names.push(uiText("и ещё ") + (list.length - 3))
  return uiText("Используется на слайдах: ") + names.join('; ') + uiText(". Слайды останутся, действие пропустится.")
}

/** Текст для подтверждения удаления. Без ответа сервера удаление остаётся доступным. */
export async function usageNote(kind: 'media' | 'macro' | 'timer' | 'prop', id: string) {
  try {
    return describeUsage(await api<Usage[]>('/api/usage?' + new URLSearchParams({ kind, id })))
  } catch { return '' }
}

export async function confirmRemoval(question: string, kind: 'macro' | 'timer' | 'prop', id: string) {
  const note = await usageNote(kind, id)
  return confirm(note ? question + '\n\n' + note : question)
}
