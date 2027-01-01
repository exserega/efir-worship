import { uiText } from '../../i18n.ts'
import { Minus, Plus } from 'lucide-react'
import { useEffect, useState, type RefObject } from 'react'

export function GridZoom({ viewport }: { viewport: RefObject<HTMLDivElement | null> }) {
  const [columns, setColumns] = useState(2)
  const [max, setMax] = useState(4)
  const count = Math.min(columns, max)
  useEffect(() => {
    const node = viewport.current!
    const observer = new ResizeObserver(([entry]) => {
      setMax(Math.max(1, Math.min(5, Math.floor(entry.contentRect.width / 330))))
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [viewport])
  useEffect(() => {
    const node = viewport.current!
    node.style.setProperty('--grid-columns', String(count))
    node.querySelector('[data-current=true]')?.scrollIntoView({ block: 'nearest' })
  }, [count, viewport])
  return <div className="grid-zoom" role="group" aria-label={uiText("Масштаб разбивки")}>
    <button type="button" className="icon-button" aria-label={uiText("Уменьшить слайды")} title={uiText("Больше слайдов в ряду")}
      disabled={count === max} onClick={() => setColumns(count + 1)}><Minus size={15}/></button>
    <input type="range" aria-label={uiText("Размер слайдов")} min={1} max={max} step={1} value={max + 1 - count}
      aria-valuetext={count + uiText(" в ряд")} disabled={max === 1} onChange={e => setColumns(max + 1 - e.target.valueAsNumber)}/>
    <button type="button" className="grid-reset" title={uiText("Вернуть исходный масштаб")} onClick={() => setColumns(2)}>
      {count}{uiText(" в ряд")}
    </button>
    <button type="button" className="icon-button" aria-label={uiText("Увеличить слайды")} title={uiText("Меньше слайдов в ряду")}
      disabled={count === 1} onClick={() => setColumns(count - 1)}><Plus size={15}/></button>
  </div>
}
