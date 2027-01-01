import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useState, type RefObject } from 'react'
import type { Material } from '../../protocol'

export function useOverflow(canvas: RefObject<HTMLDivElement | null>, material: Material, zoom: number, frameOnly = false) {
  const [warning, setWarning] = useState('')
  useLayoutEffect(() => {
    const root = canvas.current!
    function measure() {
      const area = root.getBoundingClientRect()
      const outside = [...root.querySelectorAll<HTMLElement>('.song-canvas > .song-box')].flatMap((box, i) => {
        if (!box.textContent || box.style.visibility === 'hidden') return []
        const rect = frameOnly ? area : box.getBoundingClientRect()
        if (box.dataset.play && box.querySelector('.motion-track')) return []
        const curved = box.querySelector('.curve-label text')
        if (curved) {
          const bounds = curved.getBoundingClientRect()
          return bounds.top < area.top - 1 || bounds.bottom > area.bottom + 1 ||
            bounds.left < area.left - 1 || bounds.right > area.right + 1 ? [i + 1] : []
        }
        const copy = box.querySelector('.canvas-copy, .canvas-entry, .curve-probe')
        const range = document.createRange()
        range.selectNodeContents(copy ?? box)
        const bounds = range.getBoundingClientRect()
        // У Manrope и ряда других шрифтов Range включает запас над и под строкой.
        // Для вертикальных границ берём фактическую высоту вёрстки с межстрочным интервалом.
        const rows = copy?.getBoundingClientRect() ?? box.querySelector('.song-backdrop')?.getBoundingClientRect() ?? bounds
        return rows.bottom > Math.min(area.bottom, rect.bottom) + 1 ||
          rows.top < Math.max(area.top, rect.top) - 1 ||
          bounds.left < Math.max(area.left, rect.left) - 1 ||
          bounds.right > Math.min(area.right, rect.right) + 1 ? [i + 1] : []
      })
      const plain = root.querySelector<HTMLElement>('.slide-content, .wide-song-canvas')
      setWarning(outside.length ? uiText("За рамкой · текст ") + outside.join(', ') :
        plain && plain.scrollHeight > plain.clientHeight + 1 ? uiText("Текст выходит за кадр") : '')
    }
    const observer = new ResizeObserver(measure)
    const playback = new MutationObserver(measure)
    playback.observe(root, { subtree:true, attributes:true, attributeFilter:['data-play'] })
    observer.observe(root)
    document.fonts.addEventListener('loadingdone', measure)
    measure()
    return () => {
      observer.disconnect()
      playback.disconnect()
      document.fonts.removeEventListener('loadingdone', measure)
    }
  }, [canvas, material, zoom, frameOnly])
  return warning
}
