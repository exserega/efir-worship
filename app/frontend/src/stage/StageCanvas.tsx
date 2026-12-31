import { showNow } from '../transport/showClock'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { fontFamily } from '../display/fonts'
import { timerText } from '../display/TimerReadout'
import { SlideContent } from '../display/SlideContent'
import { forOutput } from '../display/outputStyle'
import { VerseCanvas } from '../display/VerseCanvas'
import type { Material, ShowLayers, Slide } from '../protocol'
import { frame, sources } from './types'
import type { CanvasBlock, StageBlock, StageTemplate } from './types'
import './canvas.css'

export interface Content {
  material?: Material | null
  next?: Slide | null
  layers?: ShowLayers
}

export function bounds(block: CanvasBlock): CSSProperties {
  return { left: block.x, top: block.y, width: block.width, height: block.height }
}

function body(item?: Material | null) {
  return item?.kind === 'title' ? item.title : item?.text || item?.title
}

function blockText(block: StageBlock, data: Content, now: number) {
  const { material, next, layers } = data
  switch (block.source) {
    case 'current': return body(material)
    case 'next': return body(next)
    case 'text': return block.text
    case 'title': return material?.title
    case 'reference': return material?.reference || (material as Slide)?.section
    case 'note': return layers?.stage_note
    case 'timer': return layers?.timers?.stage && timerText(layers.timers.stage, now)
    case 'clock': return new Date(now).toLocaleTimeString('ru-RU', {hour:'2-digit', minute:'2-digit', second:'2-digit'})
  }
}

export function Fitted({ block, text }: { block: CanvasBlock; text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const {width, height, size, font, bold} = block
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let cancelled = false
    function fit() {
      if (!el || cancelled) return
      let min = 1, max = size
      el.style.fontSize = size + 'px'
      el.style.whiteSpace = 'pre'
      if (block.source !== 'timer' && block.source !== 'clock' && width / el.scrollWidth < .62)
        el.style.whiteSpace = 'pre-wrap'
      if (el.scrollHeight <= height && el.scrollWidth <= width) return
      while (min < max) {
        const mid = Math.ceil((min + max) / 2)
        el.style.fontSize = mid + 'px'
        if (el.scrollHeight > height || el.scrollWidth > width) max = mid - 1
        else min = mid
      }
      el.style.fontSize = min + 'px'
    }
    fit()
    if (document.fonts.status === 'loading') void document.fonts.ready.then(fit)
    return () => { cancelled = true }
  }, [text, width, height, size, font, bold, block.source])
  return <div ref={ref} className="stage-fitted" style={{fontFamily: fontFamily(font), fontWeight: bold ? 700 : 400,
    color: block.color, textAlign: block.align, fontSize: size}}>{text}</div>
}

function Block({ block, data, sample }: { block: StageBlock; data: Content; sample: boolean }) {
  const { source } = block
  const paused = data.layers?.clock_ms
  const ticking = source === 'clock' || (source === 'timer' && data.layers?.timers?.stage?.ends_at_ms)
  // Часы сцены показывают время Windows, отсчёты идут по часам показа.
  const read = source === 'clock' ? Date.now : showNow
  const [now, tick] = useState(read)
  useEffect(() => {
    if (!ticking || paused) return
    tick(read())
    const handle = setInterval(() => tick(read()), 250)
    return () => clearInterval(handle)
  }, [ticking, paused, read])
  const slide = source === 'slide' ? data.material : source === 'next_slide' ? data.next : null
  const value = blockText(block, data, paused ?? now) || (sample ? sources[source] : '')
  return <div className="stage-widget" data-source={source} style={bounds(block)}>
    {slide ? <div className="stage-thumbnail screen">
      {slide.verse_templates?.stage ? <VerseCanvas verse={slide} layout={slide.verse_templates.stage}/>
        : <SlideContent material={forOutput(slide, 'stage')}/>}
    </div>
      : value && <Fitted block={block} text={value}/>}
  </div>
}

export function StageCanvas({ layout, children, sample = false, ...data }: Content & {
  layout: StageTemplate; children?: ReactNode; sample?: boolean
}) {
  const hidden = !sample && data.layers?.hidden
  return <Artboard background={hidden ? '#000000' : layout.background}>
    {!hidden && layout.blocks.map(b => <Block key={b.id} block={b} data={data} sample={sample}/>)}
    {children}
  </Artboard>
}

export function Artboard({ children, background }: { children: ReactNode; background?: string }) {
  const viewport = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0)
  useLayoutEffect(() => {
    const node = viewport.current!
    const fit = () => setScale(Math.min(node.clientWidth / frame.width, node.clientHeight / frame.height))
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return <div className="stage-viewport" ref={viewport} style={{background:background ?? 'transparent'}}>
    <div className="stage-artboard" style={{ ...frame, transform: 'translate(-50%, -50%) scale(' + scale + ')',
      background, '--unit': (scale ? 1 / scale : 1) + 'px' } as CSSProperties}>
      {children}
    </div>
  </div>
}
