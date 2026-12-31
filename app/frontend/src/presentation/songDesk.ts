import type { Command, Slide, State } from '../protocol'
import type { SongHit } from '../transport/songs'

export type SongHint = SongHit & { positions: number[]; slideIds: string[]; approximate?: boolean; held: boolean }

export interface SongDesk {
  reveal: number
  visible: boolean
  onHint: (hit?: SongHint) => void
  state: State
  enabled: boolean
  connected: boolean
  anchor?: string
  command: (payload: Command, applied: (slide: Slide | undefined, next: State) => void) => Promise<boolean>
  begin: (hit: SongHit) => (next: State) => void
  close: () => void
  // Оператор готовит другой материал. Показ по голосу ему не мешает.
  drafting: boolean
  onFollow: (next: State) => void
}

export function prepareSong(desk: SongDesk, hit: SongHit, done?: (next: State) => void) {
  const { state, command, enabled, connected, begin } = desk
  const library = state.library
  const { presentation_id } = hit
  if (!enabled || !connected || !library || (state.advance_ms && presentation_id !== library.presentation_id)) return
  const finish = begin(hit)
  function accept(next: State) {
    if (next.library?.presentation_id !== presentation_id ||
        !next.plan.some(s => s.id === hit.slide_id && !s.disabled)) return
    finish(next)
    done?.(next)
  }
  if (presentation_id === library.presentation_id) return accept(state)
  const start = library.items.findIndex(item => item.id === library.item_id) + 1
  const ordered = [...library.items.slice(start), ...library.items.slice(0, start)]
  const item_id = ordered.find(item => item.presentation_id === presentation_id)?.id
  void command({ action:'library', operation:{ kind:'open_presentation', presentation_id, item_id } },
    (_, next) => accept(next))
}
