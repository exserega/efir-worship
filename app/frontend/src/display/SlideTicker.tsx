import { showNow } from '../transport/showClock'
import { useLayoutEffect, useRef, useState } from 'react'
import type { Display, Material, RunningTicker, SlideTicker } from '../protocol'
import type { CanvasBlock } from '../stage/types'
import { Artboard, Fitted } from '../stage/StageCanvas'
import { SongCanvas } from './SongCanvas'
import { fontFamily } from './fonts'
import './slide-ticker.css'

export function sampleTicker(slide: Material, effect: SlideTicker, started: number): RunningTicker {
  const box = slide.style?.composition?.primary
  return { ...effect, source_id:null, presentation_id:null, started_ms:started, text:slide.text, destination:slide.view?.destination ?? 'all',
    audience:slide.view?.audience !== 'media', font:box?.font ?? 'Montserrat',
    bold:box?.bold ?? true, color:box?.color ?? '#ffffff' }
}

export function tickerVisible(ticker:RunningTicker | undefined, surface:Display) {
  return ticker && (surface==='obs' || surface==='audience' && ticker.audience) &&
    (ticker.destination === 'all' || ticker.destination === surface)
}

function BlockTicker({ settings,frozen }:{settings:RunningTicker;frozen?:number|null}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const track = ref.current?.querySelector('.motion-track')
    const motion = track?.getAnimations()[0]
    if (motion) {
      motion.currentTime = Math.max(0,(frozen ?? showNow())-settings.started_ms)
      if (frozen != null) motion.pause()
      else motion.play()
    }
  },[settings.started_ms,frozen])
  return <div ref={ref} className="block-ticker">
    <SongCanvas text={settings.text} layout={settings.layout!}/>
  </div>
}

export function TickerFrame({ settings, frozen }:{ settings:RunningTicker; frozen?:number|null }) {
  if (settings.layout) return <BlockTicker settings={settings} frozen={frozen}/>
  return <Artboard>
    <div className="stage-widget slide-ticker" data-backdrop={settings.backdrop}>
      <Line settings={settings} frozen={frozen}/>
    </div>
  </Artboard>
}

const preference = window.matchMedia('(prefers-reduced-motion: reduce)')

function Line({ settings, frozen }:{ settings:RunningTicker; frozen?:number|null }) {
  const {started_ms:started, font, bold, color, text} = settings
  const block:CanvasBlock = {id:'ticker',source:'text',width:1920,height:108,x:0,y:932,
    text:text.replace(/\s+/g,' ').trim(),font,bold,color,align:'center',size:56}
  const track = useRef<HTMLSpanElement>(null)
  const [reduced, reduce] = useState(preference.matches)
  const {direction, speed} = settings
  useLayoutEffect(() => {
    const change = () => reduce(preference.matches)
    preference.addEventListener('change',change)
    return () => preference.removeEventListener('change',change)
  },[])
  useLayoutEffect(() => {
    const node = track.current
    if (!node) return
    // Считаем путь в координатах холста. После подключения или загрузки
    // шрифта восстанавливаем фазу по времени показа слайда.
    let animation: Animation | undefined
    let last = -1
    const sync = () => {
      const width = node.offsetWidth
      if (last === width) return
      last = width
      const path = [block.width, -width]
      if (direction === 'right') path.reverse()
      animation?.cancel()
      animation = node.animate(path.map(x => ({transform:'translateX('+x+'px)'})), {
        duration:1000*(block.width+width)/speed, iterations:Infinity,
      })
      if (frozen != null) animation.pause()
      animation.currentTime = Math.max(0,(frozen ?? showNow())-started)
    }
    const observer = new ResizeObserver(sync)
    observer.observe(node)
    sync()
    return () => { observer.disconnect(); animation?.cancel() }
  },[started,frozen,direction,speed,block.width,reduced])
  if (reduced) return <Fitted block={block} text={block.text}/>
  return <span ref={track} className="slide-ticker-track" style={{fontFamily:fontFamily(block.font),
    fontWeight:block.bold ? 700 : 400, fontSize:Math.min(block.size,block.height*.8),color:block.color}}>
    {block.text}
  </span>
}
