import { useLayoutEffect, useRef } from 'react'

// Верхний слой браузера позволяет выйти за нижнюю границу центральной сетки.
export function useDropdown(visible:boolean, close:()=>void, allowAbove=false) {
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!visible) return
    const node = panel.current!
    const anchor = root.current!
    function position() {
      const {top,bottom,left,width} = anchor.getBoundingClientRect()
      const above = allowAbove && innerHeight-bottom < 502 && top > innerHeight-bottom
      node.style.setProperty('--field-width',width+'px')
      node.style.top = above ? 'auto' : bottom+4+'px'
      node.style.bottom = above ? innerHeight-top+4+'px' : 'auto'
      node.style.left = Math.max(4,Math.min(left,innerWidth-node.offsetWidth-6))+'px'
      node.style.maxHeight = Math.max(80,Math.min(490,(above ? top : innerHeight-bottom)-12))+'px'
    }
    function outside(event:Event) {
      if (!anchor.contains(event.target as Node)) close()
    }
    node.showPopover()
    position()
    const observer = new ResizeObserver(position)
    observer.observe(anchor)
    window.addEventListener('resize',position)
    if (allowAbove) window.addEventListener('scroll',position,true)
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('focusin',outside,true)
    return () => {
      observer.disconnect()
      if (node.matches(':popover-open')) node.hidePopover()
      window.removeEventListener('resize',position)
      window.removeEventListener('scroll',position,true)
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('focusin',outside,true)
    }
  },[visible,allowAbove])
  return {root,panel}
}
