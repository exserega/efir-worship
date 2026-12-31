import type { SongHit, SongResults } from '../transport/songs'

import type { PageResult } from './pageSongIndex'

export interface Suggestion {
  data: SongResults
  song?: SongHit
  hit?: SongHit
  heard: string
  version: string
  time: number
  held: boolean
  local?: boolean
  approximate?: boolean
  reason?: PageResult['reason']
  bannerExpired?: boolean
}

export function hold(old: Suggestion): Suggestion
export function hold(old?: Suggestion): Suggestion | undefined
export function hold(old?: Suggestion) {
  return old && !old.held ? { ...old, held:true } : old
}

// Более короткая расшифровка той же строки не должна расширить уже
// уточнённый список, переставить кнопки или заменить точное совпадение догадкой.
export function recommend(old: Suggestion | undefined, next: Suggestion): Suggestion {
  if (!old || old.version !== next.version || !old.song) return next
  if (!next.song) {
    // При одинаковом припеве в нескольких версиях не оставляем на экране
    // совсем другую песню, когда уже есть четыре точных слова новой.
    const { hits, tied } = next.data
    const otherVersions = tied > 1 && tied <= hits.length && hits.slice(0, tied).every(hit =>
      hit.exact_words >= 4 && hit.presentation_id !== old.song?.presentation_id)
    return otherVersions ? next : hold(old)
  }
  if (old.song.presentation_id !== next.song.presentation_id) return next

  const previous = old.data.hits.slice(0, old.data.tied)
  const ids = new Set(next.data.hits.slice(0, next.data.tied).map(hit => hit.slide_id))
  if (!previous.some(hit => ids.has(hit.slide_id))) return next
  const narrowed = ids.size < previous.length && next.song.exact_words > old.song.exact_words
  if (!old.approximate && next.approximate && next.reason !== 'context' && !narrowed) return hold(old)
  if (ids.size > previous.length && next.song.exact_words <= old.song.exact_words) return hold(old)

  // Выбор оператором соседнего слайда меняет порядок выдачи с теми же словами.
  if (previous.length > 1 && old.heard === next.heard && previous.length === ids.size &&
      previous.every(hit => ids.has(hit.slide_id))) {
    return { ...old, time:next.time, held:next.held, bannerExpired:next.bannerExpired }
  }
  return next
}
