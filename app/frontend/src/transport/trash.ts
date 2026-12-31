import { api } from './http'

export interface TrashItem {
  entry: string
  title: string
  deleted_ms: number
  folder: string | null
  preview: string
  slides: number
  versions: number
}

export function readTrash(signal: AbortSignal) {
  return api<TrashItem[]>('/api/presentations/trash', { signal })
}
