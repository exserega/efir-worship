import { useState, type MouseEvent } from 'react'
import type { Slide } from '../../protocol'

// Текущий слайд остаётся образцом. Песню отмечаем в её границах, обычные слайды — вместе.
export function useGridSelection(slides: Slide[], source: Slide) {
  const [marked, set] = useState(new Set<string>())
  const related = (s: Slide) => source.kind === 'song' ? s.kind === 'song' && s.song_id === source.song_id : s.kind !== 'song'
  const targets = slides.filter(s => related(s) && s.id !== source.id)
  const ids = new Set(targets.filter(s => marked.has(s.id)).map(s => s.id))
  function clear() { set(new Set()) }
  function mark(items: Slide[]) { set(new Set(items.map(s => s.id))) }
  function capture(e: MouseEvent) {
    if (!(e.ctrlKey || e.metaKey || e.shiftKey)) return
    const element = e.target as HTMLElement
    if (element.closest('.canvas-entry')) return
    const card = element.closest<HTMLElement>('[data-card],[data-slide]')
    if (!card) return
    const number = Number(card.dataset.card ?? card.dataset.slide)
    const target = slides[number]
    e.preventDefault()
    e.stopPropagation()
    if (target === source) return clear()
    if (!targets.includes(target)) return
    const next = new Set(ids)
    if (e.shiftKey) {
      const active = slides.indexOf(source)
      for (const s of slides.slice(Math.min(active, number), Math.max(active, number) + 1)) {
        if (targets.includes(s)) next.add(s.id)
      }
    } else if (next.has(target.id)) next.delete(target.id)
    else next.add(target.id)
    set(next)
  }
  return { ids, clear, mark, capture }
}
