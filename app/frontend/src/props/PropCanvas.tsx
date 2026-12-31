import { showNow } from '../transport/showClock'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { mediaUrl } from '../media/types'
import { QrFrame } from '../translation/QrFrame'
import { Artboard, bounds, Fitted } from '../stage/StageCanvas'
import type { ActiveProp, Prop, PropBlock } from './types'
import './canvas.css'

function Clip({ src, frozen, started }: { src: string; frozen?: number | null; started?: number }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const video = ref.current!
    function sync() {
      if (started && Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = Math.max(0, ((frozen ?? showNow()) - started) / 1000) % video.duration
      }
      if (frozen != null || !started) video.pause()
      else void video.play().catch(() => {})
    }
    if (video.readyState) sync()
    video.addEventListener('loadedmetadata', sync)
    return () => video.removeEventListener('loadedmetadata', sync)
  }, [src, frozen, started])
  return <video ref={ref} src={src} muted loop playsInline preload="metadata"/>
}

function Clock({ block, frozen }: { block: PropBlock; frozen?: number | null }) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    if (frozen != null) return
    const timer = window.setInterval(() => set(Date.now()), 500)
    return () => clearInterval(timer)
  }, [frozen])
  return <Fitted block={block} text={new Date(frozen ?? now).toLocaleTimeString('ru-RU')}/>
}

export function PropCanvas({ item, children, frozen, started }: {
  item: Prop; children?: ReactNode; frozen?: number | null; started?: number
}) {
  if (item.qr) return <QrFrame design={item.qr} image={item.blocks[0]}/>
  return <Artboard>
    {item.blocks.map(b => {
      const url = b.asset_id && mediaUrl({id:b.asset_id})
      const shape = b.source === 'rectangle' || b.source === 'ellipse'
      return <div className="stage-widget prop-object" key={b.id} data-source={b.source}
        style={{...bounds(b), opacity:b.opacity/100, background:shape ? b.color : undefined,
          borderRadius:b.source === 'ellipse' ? '50%' : undefined, objectFit:b.fit}}>
        {b.source === 'text' && <Fitted block={b} text={b.text}/>}
        {b.source === 'clock' && <Clock block={b} frozen={frozen}/>}
        {b.source === 'image' && url && <img alt="" src={url}/>}
        {b.source === 'video' && url && <Clip src={url} frozen={frozen} started={started}/>}
      </div>
    })}
    {children}
  </Artboard>
}

function key(cue: ActiveProp) {
  return cue.prop.id + '/' + cue.started_ms
}

export function PropStack({ cues, frozen }: { cues: ActiveProp[]; frozen?: number | null }) {
  const [shown, set] = useState(cues)
  useLayoutEffect(() => {
    set(previous => {
      const leaving = previous.filter(c => c.prop.transition !== 'instant' && !cues.some(next => key(next) === key(c)))
      return [...leaving, ...cues]
    })
  }, [cues])
  return shown.map(cue => {
    const item = cue.prop
    const leaving = !cues.some(c => key(c) === key(cue))
    const age = Math.max(0, showNow() - cue.started_ms)
    return <div key={key(cue)} className="prop-show" data-id={item.id} data-effect={item.transition}
      data-leaving={leaving} style={{animationDuration:item.duration_ms+'ms',
        animationDelay:leaving ? '0s' : '-' + Math.min(item.duration_ms, age) + 'ms'}}
      onAnimationEnd={e => {
        if (leaving && e.target === e.currentTarget) set(list => list.filter(c => key(c) !== key(cue)))
      }}>
      <PropCanvas item={item} frozen={frozen} started={cue.started_ms}/>
    </div>
  })
}
