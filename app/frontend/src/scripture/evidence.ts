import { uiText } from '../i18n.ts'
import type { Evidence, VoiceMatch } from './useVoice'

const labels: Record<Evidence, string> = {
  exact: uiText("Явная ссылка"),
  semantic: uiText("По смыслу · проверьте"),
  context: uiText("По контексту"),
  single: uiText("Проверьте ссылку"),
  quote: uiText("Совпадение по цитате"),
  similar_quote: uiText("Похожая цитата"),
}

function consecutiveWords(n: number) {
  const ending = n % 100
  const word = ending >= 11 && ending <= 14 ? uiText("слов") : n % 10 === 1 ? uiText("слово")
    : [2, 3, 4].includes(n % 10) ? uiText("слова") : uiText("слов")
  return n + ' ' + word + uiText(" подряд")
}

export function evidenceLabel(match: VoiceMatch, translation = match.verses[0]?.translation) {
  if (match.intent === 'next') return uiText("Следующий стих")
  if (match.intent === 'previous') return uiText("Предыдущий стих")
  if (match.intent === 'translation') return uiText("Смена перевода")
  if (match.intent === 'correct') return uiText("Исправление")
  const stats = match.quote_stats?.[translation]
  if (!stats) return labels[match.evidence]
  if (stats.exact) return uiText("Дословно · ") + consecutiveWords(stats.consecutive)
  if (stats.matched < 3) return uiText("Похоже · ") + consecutiveWords(stats.consecutive)
  return uiText("Похоже · ") + stats.matched + uiText(" из ") + stats.total + uiText(" ключевых слов")
}
