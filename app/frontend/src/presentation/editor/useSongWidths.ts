import { useLayoutEffect, type RefObject } from 'react'
import type { Slide } from '../../protocol'

// В сетке даже соседние колонки иногда отличаются на долю пикселя.
// В «Кадрах» к остальным слайдам применяем масштаб открытого холста.
export function useSongWidths(dialog: RefObject<HTMLDialogElement | null>, slides: Slide[], grid: boolean,
  update: (value: Map<string, number>) => void) {
  const ids = JSON.stringify(slides.filter(s => s.kind === 'song' && s.style?.composition).map(s => s.id))
  useLayoutEffect(() => {
    const root = dialog.current!
    const widths = new Map<string, number>()
    const observer = new ResizeObserver(entries => {
      let changed = false
      for (const { target, contentRect } of entries) {
        const id = grid ? target.closest<HTMLElement>('[data-slide-id]')?.dataset.slideId : ''
        const width = target.querySelector('.song-canvas')?.getBoundingClientRect().width ?? contentRect.width
        if (id == null || !width || widths.get(id) === width) continue
        widths.set(id, width)
        changed = true
      }
      if (changed) update(new Map(widths))
    })
    root.querySelectorAll('.studio-stage .studio-canvas').forEach(canvas => observer.observe(canvas))
    return () => observer.disconnect()
  }, [dialog, grid, ids, update])
}
