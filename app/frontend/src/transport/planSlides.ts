import { uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import type { Slide } from '../protocol'
import { api } from './http'

interface Frames { slides:Slide[]; catalog_version:number }

const pages = new Map<string,Promise<Frames>>()

export function readSlides(id:string, signal?:AbortSignal) {
  return api<Frames>('/api/presentations/' + encodeURIComponent(id) + '/slides', {signal})
}

// Повтор одной песни в плане разделяет чтение, но не выделение и не команды.
function page(id:string, key:string, version:number) {
  let current = pages.get(key)
  if (!current) {
    current = readSlides(id).then(result => {
      if (result.catalog_version !== version) throw new Error(uiText("Каталог изменился."))
      return result
    })
    pages.set(key, current)
    if (pages.size > 40) pages.delete(pages.keys().next().value!)
    current.catch(() => { if (pages.get(key) === current) pages.delete(key) })
  }
  return current
}

export function usePlanSlides(id:string, epoch:string, version:number, connected:boolean) {
  const key = JSON.stringify([epoch, version, id])
  const [loaded, setLoaded] = useState<{key:string; slides?:Slide[]}>()
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!connected || !id) return
    let valid = true
    page(id, key, version).then(
      result => { if (valid) setLoaded({key, slides:result.slides}) },
      () => { if (valid) setLoaded({key}) },
    )
    return () => { valid = false }
  }, [connected, id, key, version, attempt])
  const matches = loaded?.key === key
  return {
    slides:matches ? loaded.slides : undefined,
    failed:matches && !loaded.slides,
    retry:() => { setLoaded(undefined); retry(n => n + 1) },
  }
}
