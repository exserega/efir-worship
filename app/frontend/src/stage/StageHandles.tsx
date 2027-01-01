import { uiText } from '../i18n.ts'
import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { alignDrag } from '../presentation/editor/alignment'
import type { Guides } from '../presentation/editor/alignment'
import { bounds } from './StageCanvas'
import { frame, objectNames } from './types'
import type { CanvasBlock } from './types'
import { clampBlock } from './layout'

interface Drag<T> {
  start: T; index: number; x: number; y: number; edge: string; scale: number
}
interface Props<T> {
  layout: T; selected: number; select: (index: number) => void
  preview: (value: T) => void; commit: (previous: T) => void
}

export function StageHandles<T extends {blocks: CanvasBlock[]}>({ layout, selected, select, preview, commit }: Props<T>) {
  const drag = useRef<Drag<T> | null>(null)
  const [guides, showGuides] = useState<Guides>({})

  function start(e: PointerEvent<HTMLDivElement>, index: number) {
    if (e.button !== 0 || drag.current) return
    e.preventDefault()
    const element = e.currentTarget
    element.focus()
    element.setPointerCapture(e.pointerId)
    const scale = frame.width / element.parentElement!.getBoundingClientRect().width
    drag.current = { start: layout, index, x: e.clientX, y: e.clientY, edge: (e.target as HTMLElement).dataset.edge ?? '', scale }
    select(index)
  }

  function move(e: PointerEvent) {
    const d = drag.current
    if (!d) return
    const blocks = d.start.blocks
    const initial = blocks[d.index]
    const result = alignDrag({ ...frame, primary: blocks[0], additional: blocks.slice(1) }, [d.index], initial,
      d.edge, e.clientX - d.x, e.clientY - d.y, d.scale, d.scale, !e.altKey)
    const rect = result.rect
    if (d.edge) {
      const left = d.edge.includes('w'), top = d.edge.includes('n')
      const right = initial.x + initial.width, bottom = initial.y + initial.height
      rect.width = Math.max(48, Math.min(rect.width, left ? right : frame.width - initial.x))
      rect.height = Math.max(32, Math.min(rect.height, top ? bottom : frame.height - initial.y))
      if (left) rect.x = right - rect.width
      if (top) rect.y = bottom - rect.height
    }
    const changed = clampBlock({ ...initial, ...rect })
    showGuides(result.guides)
    preview({ ...d.start, blocks: blocks.map((b, i) => i === d.index ? changed : b) })
  }

  function end(cancel: boolean) {
    const d = drag.current
    if (!d) return
    drag.current = null
    showGuides({})
    if (cancel) preview(d.start)
    else commit(d.start)
  }

  return <>
    {layout.blocks.map((b: CanvasBlock, index) =>
      <div key={b.id} style={bounds(b)} className="stage-handle" data-selected={selected === index}
        role="button" tabIndex={0} aria-label={uiText("Блок ") + (index + 1) + ' · ' + objectNames[b.source]}
        onKeyDown={e => { if (e.key === 'Enter') select(index) }}
        onPointerDown={e => start(e, index)} onPointerMove={move}
        onPointerUp={() => end(false)} onPointerCancel={() => end(true)} onLostPointerCapture={() => end(true)}>
        {selected === index && ['nw','n','ne','e','se','s','sw','w'].map(edge => <i key={edge} data-edge={edge}/>)}
      </div>)}
    {guides.x && <i className="stage-guide" data-line={guides.x.source} style={{ left: guides.x.value, top: 0, height: '100%' }}/>}
    {guides.y && <i className="stage-guide" data-line={guides.y.source} style={{ top: guides.y.value, left: 0, width: '100%' }}/>}
  </>
}
