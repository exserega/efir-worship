import { useEffect, useRef } from 'react'

type Host = EventTarget & { postMessage: (message: string) => void }

export function useHeaderMark() {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const host = (window as Window & { chrome?: { webview?: Host } }).chrome?.webview
    const header = ref.current
    const mark = header?.querySelector<HTMLElement>('.identity')
    if (!host || !header || !mark) return

    const observer = new ResizeObserver(() => {
      const native = getComputedStyle(mark).visibility === 'hidden' && mark.offsetWidth > 0
      const height = native ? Math.round(header.getBoundingClientRect().height * devicePixelRatio) : 0
      host.postMessage('header:height:' + height)
    })
    const accept = (event: Event) => {
      if ((event as MessageEvent).data !== 'header:native') return
      header.dataset.nativeMark = 'true'
      observer.observe(mark)
      observer.observe(header)
    }
    host.addEventListener('message', accept)
    host.postMessage('header:ready')
    return () => {
      observer.disconnect()
      host.removeEventListener('message', accept)
      delete header.dataset.nativeMark
      host.postMessage('header:height:0')
    }
  }, [])
  return ref
}
