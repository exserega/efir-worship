import { runStyle, sections } from './textRuns'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { letterInk } from './effectStyle'
import type { TextBox } from '../protocol'

// Для длинной строки с переносами сохраняем обычную вёрстку, чтобы не обрезать слова в конце пути.
export function CurvedText({ box, text }: { box: TextBox; text: string }) {
  const path = useId()
  const probe = useRef<HTMLSpanElement>(null)
  const [fits, setFits] = useState(false)
  useLayoutEffect(() => {
    const node = probe.current!
    const measure = () => {
      const style = getComputedStyle(node)
      setFits(node.getBoundingClientRect().height <= parseFloat(style.lineHeight) + .5 &&
        node.scrollWidth <= node.clientWidth + 1)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    measure()
    return () => observer.disconnect()
  }, [text, box])
  const { width, height, size, align, vertical } = box
  const ink = letterInk(box.effects)
  const bend = width * (box.effects?.curve ?? 0) / 600
  const mid = vertical === 'center' ? height / 2 :
    vertical === 'top' ? (size + Math.abs(bend)) / 2 : height - (size + Math.abs(bend)) / 2
  const y = mid + bend / 2
  return <>
    <span ref={probe} className="curve-probe" style={{ position: fits ? 'absolute' : 'static',
      width: '100%', visibility: fits ? 'hidden' : 'visible', pointerEvents: 'none' }} aria-hidden={fits}>{sections(box.runs, text.length).map(r =>
        <span key={r.start} style={runStyle(box, r)}>{text.slice(r.start, r.end)}</span>)}</span>
    {fits && <svg className="curve-label" viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" overflow="visible">
      <defs><path id={path} d={`M 0 ${y} Q ${width / 2} ${y - 2 * bend} ${width} ${y}`} /></defs>
      <text fill={ink.fill ?? 'currentColor'} stroke={ink.stroke} strokeWidth={ink.width} paintOrder="stroke fill"
        fontSize={size} letterSpacing={box.tracking} dominantBaseline="central"
        textAnchor={align === 'center' ? 'middle' : align === 'left' ? 'start' : 'end'}>
        <textPath href={'#' + path} startOffset={align === 'center' ? '50%' : align === 'left' ? '0%' : '100%'}>{sections(box.runs, text.length).map(r =>
          <tspan key={r.start} style={runStyle(box, r)} fill={r.color}>{text.slice(r.start, r.end)}</tspan>)}</textPath>
      </text>
    </svg>}
  </>
}
