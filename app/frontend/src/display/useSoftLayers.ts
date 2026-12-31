import { useLayoutEffect, useRef } from 'react'
import { softSlide, vanish } from './softChange'

const soft = '.show-banner, .output-countdown, .show-graphics > img'

/** Сообщение, таймер и логотип проявляются и гаснут. Снятый узел React уже отпустил, поэтому возвращаем его до конца затухания. */
export function useSoftLayers(enabled: boolean) {
  const root = useRef<HTMLDivElement>(null)
  const shown = useRef(new Set<HTMLElement>())
  useLayoutEffect(() => {
    const layer = root.current
    if (!layer || !enabled) {
      shown.current.clear()
      return
    }
    const present = new Set([...layer.children].filter((node): node is HTMLElement =>
      node instanceof HTMLElement && node.matches(soft) && !node.dataset.leaving))
    for (const node of shown.current) if (!node.isConnected) {
      node.dataset.leaving = 'true'
      layer.append(node)
      vanish(node, softSlide * .6)
      window.setTimeout(() => node.remove(), softSlide * .6 + 20)
    }
    for (const node of present) if (!shown.current.has(node)) {
      node.animate([{ opacity: 0 }, { opacity: 0, offset: .3 }, { opacity: 1 }], softSlide)
    }
    shown.current = present
  })
  return root
}
