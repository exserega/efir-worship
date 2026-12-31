import { useEffect, useState } from 'react'
import { mediaUrl } from '../media/types'
import type { PlanExtra } from './libraryProtocol'

// Старые записи могут не содержать длительность. Читаем только метаданные,
// один раз на файл для повторов в списке и в центральной области.
const lengths = new Map<string,Promise<number>>()

function measure(url:string) {
  let pending = lengths.get(url)
  if (pending) return pending
  pending = new Promise<number>(resolve => {
    const player = document.createElement('video')
    const timer = window.setTimeout(() => finish(0),10000)
    function finish(seconds:number) {
      clearTimeout(timer)
      player.onloadedmetadata = player.onerror = null
      player.removeAttribute('src')
      player.load()
      if (!seconds) lengths.delete(url)
      resolve(seconds)
    }
    player.preload = 'metadata'
    player.muted = true
    player.onloadedmetadata = () => finish(Number.isFinite(player.duration) ? player.duration : 0)
    player.onerror = () => finish(0)
    player.src = url
  })
  if (lengths.size >= 200) lengths.delete(lengths.keys().next().value!)
  lengths.set(url,pending)
  return pending
}

export function usePlanDuration(extra:PlanExtra) {
  const [loaded,set] = useState<{url:string;seconds:number}>()
  const asset = extra.asset
  const known = asset?.options?.duration || extra.duration
  const url = !known && asset && asset.kind !== 'image' ? mediaUrl(asset) : ''
  useEffect(() => {
    if (!url) return
    let active = true
    void measure(url).then(seconds => { if (active) set({url,seconds}) })
    return () => { active = false }
  },[url])
  const n = Math.round(known || (loaded?.url === url ? loaded.seconds : 0))
  return n > 0 ? Math.floor(n/60) + ':' + String(n%60).padStart(2,'0') : ''
}
