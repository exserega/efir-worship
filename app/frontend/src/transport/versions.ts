import type { Slide } from '../protocol'
import { api } from './http'

export interface Version {
  number: number
  title: string
  saved_ms: number | null
  summary: string
}

export interface VersionHistory {
  library_id: string
  versions: Version[]
  selected: number
  current: Slide[]
  slides: Slide[]
  previous: Slide[] | null
}

export function readVersions(id: string, number: number | undefined, signal: AbortSignal) {
  const suffix = number === undefined ? '' : '?number=' + number
  return api<VersionHistory>('/api/presentations/' + encodeURIComponent(id) + '/versions' + suffix, {signal})
}
