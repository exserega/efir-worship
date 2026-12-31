import type { Options } from './options'

export type MusicState = 'starting' | 'playing' | 'paused' | 'stopped'

export interface MediaAsset {
  options?: Options | null
  id: string
  name: string
  kind: 'image' | 'video' | 'audio'
  content_type: string
  poster?: boolean
  source_id?: string | null
  previewUrl?: string
  size: number
}

export type MediaFit = 'contain' | 'cover' | 'blur' | 'fill'

export interface MediaCollection {
  id: string
  name: string
  asset_ids: string[]
}

export interface MediaCue {
  asset: MediaAsset
  clip?: boolean
  finished?: boolean
  pending?: MediaAsset[]
  start_ms: number
  paused_ms: number | null
  fit?: MediaFit
}

export function mediaUrl(asset: Pick<MediaAsset, 'id'> & Partial<MediaAsset>) {
  if (asset.previewUrl) return asset.previewUrl
  if (asset.kind === 'audio') {
    return '/api/media/' + encodeURIComponent(asset.source_id ?? asset.id) + '/source?scope=audio'
  }
  if (asset.kind === 'image' || asset.kind === 'video') {
    return '/api/media/' + encodeURIComponent(asset.source_id ?? asset.id) + '/source'
  }
  return '/api/media/' + encodeURIComponent(asset.id)
}

export interface MediaPlaylist {
  id: string
  name: string
  entries: { key: string; name: string; asset_id: string | null; duration?: number | null; issue: string | null }[]
  children: MediaPlaylist[]
}
