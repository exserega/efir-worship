import type { Evidence, VoiceMatch } from './useVoice'

const labels: Record<Evidence, string> = {
  exact: 'Явная ссылка',
  semantic: 'По смыслу · проверьте',
  context: 'По контексту',
  single: 'Проверьте ссылку',
  quote: 'Совпадение по цитате',
  similar_quote: 'Похожая цитата',
}

function consecutiveWords(n: number) {
  const ending = n % 100
  const word = ending >= 11 && ending <= 14 ? 'слов' : n % 10 === 1 ? 'слово'
    : [2, 3, 4].includes(n % 10) ? 'слова' : 'слов'
  return n + ' ' + word + ' подряд'
}

export function evidenceLabel(match: VoiceMatch, translation = match.verses[0]?.translation) {
  if (match.intent === 'next') return 'Следующий стих'
  if (match.intent === 'previous') return 'Предыдущий стих'
  if (match.intent === 'translation') return 'Смена перевода'
  if (match.intent === 'correct') return 'Исправление'
  const stats = match.quote_stats?.[translation]
  if (!stats) return labels[match.evidence]
  if (stats.exact) return 'Дословно · ' + consecutiveWords(stats.consecutive)
  if (stats.matched < 3) return 'Похоже · ' + consecutiveWords(stats.consecutive)
  return 'Похоже · ' + stats.matched + ' из ' + stats.total + ' ключевых слов'
}
