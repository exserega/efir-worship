import { useEffect, useState } from 'react'
import { defaults } from './outputs'
import type { Settings } from './outputs'

export function usePhysicalOutput() {
  const [settings, configure] = useState<Settings>()
  const [size, resize] = useState([innerWidth,innerHeight])
  useEffect(() => {
    const host = (window as Window & {chrome?:{webview?:EventTarget & {postMessage:(data:string)=>void}}}).chrome?.webview
    if (!host) return
    function receive(event: Event) {
      const data = (event as MessageEvent).data
      if (data?.type !== 'output-settings') return
      configure({...defaults, ...data.settings})
      document.body.style.background = '#000'
      document.body.style.overflow = 'hidden'
      document.body.style.cursor = 'none'
    }
    function update() { resize([innerWidth,innerHeight]) }
    host.addEventListener('message',receive)
    window.addEventListener('resize',update)
    host.postMessage('output-ready')
    return () => {
      window.removeEventListener('resize',update)
      host.removeEventListener('message',receive)
      document.body.style.removeProperty('background')
      document.body.style.removeProperty('overflow')
      document.body.style.removeProperty('cursor')
    }
  }, [])
  return { settings, size }
}
