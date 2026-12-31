import { useEffect, useState } from 'react'
import type { MediaAsset, MediaCollection, MediaPlaylist } from '../media/types'
import { api } from './http'

export type FindScope = 'songs' | 'plans' | 'media' | 'audio' | 'presentations'
export type Contents = Record<string, string[]>
export type SearchFile = { file: MediaAsset; folders: string[] }

async function loadFiles(audio: boolean, signal: AbortSignal): Promise<SearchFile[]> {
  const suffix = audio ? '?scope=audio' : ''
  const [files, lists, collections] = await Promise.all([
    api<MediaAsset[]>('/api/media' + suffix, {signal}),
    api<MediaPlaylist[]>('/api/media/playlists' + suffix, {signal}),
    audio ? [] : api<MediaCollection[]>('/api/media/collections', {signal}),
  ])
  const locations = new Map<string, Set<string>>()
  function add(id: string, name: string) {
    if (!locations.has(id)) locations.set(id, new Set())
    locations.get(id)!.add(name)
  }
  function visit(groups: MediaPlaylist[], parent = '') {
    for (const group of groups) {
      const path = parent + group.name
      for (const entry of group.entries) if (entry.asset_id) add(entry.asset_id, path)
      visit(group.children, path + ' / ')
    }
  }
  visit(lists)
  for (const group of collections) for (const id of group.asset_ids) add(id, group.name)
  return files.map(file => ({file, folders:Array.from(locations.get(file.id) ?? [])}))
}

type Result = { scope:FindScope; files?:SearchFile[]; contents?:Contents; error?:boolean }

// Состав планов и тексты слайдов загружаются только для открытой вкладки.
export function useFindSource(scope:FindScope, version?:number) {
  const [result, setResult] = useState<Result>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (scope === 'songs') return
    const controller = new AbortController()
    const signal = controller.signal
    setResult(undefined)
    const request = scope === 'audio' || scope === 'media'
      ? loadFiles(scope === 'audio', signal).then(files => ({scope, files}))
      : api<Contents>('/api/catalog/contents?kind=' + scope, {signal}).then(contents => ({scope, contents}))
    request.then(value => {
      if (!signal.aborted) setResult(value)
    }).catch(() => {
      if (!signal.aborted) setResult({scope, error:true})
    })
    return () => controller.abort()
  }, [scope, version, attempt])
  return { data: result?.scope === scope ? result : undefined, retry:() => retry(n => n + 1) }
}
