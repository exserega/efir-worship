import type { SongArchive } from '../presentation/libraryProtocol'
import { api } from './http'

export function readSongs(signal: AbortSignal) {
  return api<SongArchive>('/api/songs/care', { signal })
}
