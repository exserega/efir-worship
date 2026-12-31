import type { Material, Verse } from '../protocol'
import type { VoiceMatch } from './useVoice'

const spoken = new Set(['mention', 'show', 'read'])

export function verseKey(reference: string) {
  return reference.split(' · ')[0]
}

/**
 * Стих, который можно показать без подтверждения: один явно названный адрес с текстом в нужном переводе.
 * Цитата, пересказ, исправление, шаг от прошлого стиха и несколько адресов остаются подсказкой.
 */
export function namedVerse(matches: VoiceMatch[], translation: string): Verse | undefined {
  const [match] = matches
  if (matches.length !== 1 || match.evidence !== 'exact' || !spoken.has(match.intent)) return
  return translation ? match.verses.find(verse => verse.translation === translation) : match.verses[0]
}

// Короткий отрывок читают целиком. Длинный начинается с первого стиха, дальше его листают.
export function shortPassage(verse: Verse) {
  return verse.text.split('\n').length <= 3 && verse.text.length <= 400
}

export function onScreen(verse: Verse, overlay?: Material | null) {
  return overlay?.kind === 'scripture' && verseKey(overlay.reference) === verse.reference
}
