import type { KeyboardEvent } from 'react'

// Стрелки переносят фокус по плиткам без показа. Число колонок берём из фактической раскладки.
export function moveTileFocus(event: KeyboardEvent<HTMLElement>) {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
  const tiles = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button.media-tile'))
  const index = tiles.indexOf(document.activeElement as HTMLElement)
  if (index < 0) return
  const columns = Math.max(1, tiles.filter(tile => tile.offsetTop === tiles[0].offsetTop).length)
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key]
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tiles.length - 1 : step === undefined ? -1 : index + step
  if (step === undefined && next < 0) return
  event.preventDefault()
  tiles[next]?.focus()
}
