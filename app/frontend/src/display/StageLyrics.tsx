import { uiText } from '../i18n.ts'
import { useLayoutEffect, useRef } from 'react'
import type { Material, Slide } from '../protocol'
import { displayVerse } from './verseLayout'
import './stage-lyrics.css'

function content(material: Material) {
  if (material.kind === 'scripture') return displayVerse(material).text || material.title
  return material.kind === 'title' ? material.title : material.text || material.title
}

function fitText(area: HTMLDivElement, limit: number) {
  const paragraph = area.querySelector('p')!
  // Сохраняем авторские переносы, пока строки читаются без сильного уменьшения.
  paragraph.style.whiteSpace = 'pre'
  paragraph.style.fontSize = limit + 'px'
  const scale = Math.min(area.clientWidth / paragraph.scrollWidth, area.clientHeight / paragraph.scrollHeight)
  if (scale < .65) paragraph.style.whiteSpace = 'pre-wrap'
  let low = 0, high = limit
  for (let i = 0; i < 10; i++) {
    const size = (low + high) / 2
    paragraph.style.fontSize = size + 'px'
    if (paragraph.scrollHeight > area.clientHeight || paragraph.scrollWidth > area.clientWidth) high = size
    else low = size
  }
  paragraph.style.fontSize = low + 'px'
  return low
}

export function StageLyrics({ material, next, header }: { material: Material; next?: Slide | null; header: boolean }) {
  const main = useRef<HTMLDivElement>(null)
  const below = useRef<HTMLDivElement>(null)
  const current = content(material)
  const upcoming = next && content(next)

  useLayoutEffect(() => {
    const area = main.current
    const following = below.current
    if (!area) return
    const fit = () => {
      if (!area.clientHeight) return
      const size = fitText(area, area.clientWidth * .082)
      if (following) fitText(following, Math.min(following.clientWidth * .047, size * .72))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(area)
    if (following) observer.observe(following)
    fit()
    return () => observer.disconnect()
  }, [current, upcoming, header])

  return <div className="stage-lyrics" data-header={header}>
    <div ref={main} aria-label={uiText("Сейчас")}><p>{current}</p></div>
    {upcoming && <div ref={below} aria-label={uiText("Далее")}><p>{upcoming}</p></div>}
  </div>
}
