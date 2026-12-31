import { api, json } from './http'

export interface SongPosition {
  slide_id: string
  number: number
  section: string
  excerpt: string
}

export interface SongHit extends SongPosition {
  presentation_id: string
  title: string
  next_slide?: SongPosition | null
  additional: boolean
  following?: string | null
  exact_words: number
  word_count: number
  // Сколько слов слайда осталось после услышанных. Есть только у открытой страницы.
  remaining?: number
}

export interface SongResults {
  hits: SongHit[]
  total: number
  tied: number
}

export function searchSongs(text: string, anchor: string | undefined, signal: AbortSignal, live = false) {
  return api<SongResults>('/api/songs/search', { ...json({ text, anchor, live }), signal })
}
