import { showNow } from '../transport/showClock'
import { useLayoutEffect, useRef, useState } from 'react'
import { mediaUrl } from './types'
import { MediaPoster } from './MediaPoster'
import type { MediaAsset, MediaCue, MediaFit } from './types'
import { defaults, length, type Options } from './options'
import { VideoLayer } from './VideoLayer'
import { appear, softMedia, vanish } from '../display/softChange'
import './backdrop.css'

export interface PlaybackProps {
  cue: MediaCue
  audience?: boolean
  leaving?: boolean
  onDuration?: (id: string, seconds: number) => void
  onSize?: (width: number, height: number) => void
  onFailure?: () => void
  onReady?: () => void
}

function Picture({ cue, onFailure, onSize, onReady }: PlaybackProps) {
  const alpha = cue.asset.options?.alpha
  const src = mediaUrl(cue.asset)
  const canvas = useRef<HTMLCanvasElement>(null)
  const image = useRef<HTMLImageElement>(null)
  function prepare() {
    const img = image.current!
    if (!img.naturalWidth) return
    onSize?.(img.naturalWidth, img.naturalHeight)
    // Крупное фото декодируем заранее, иначе первый кадр перехода пропадёт.
    void img.decode().catch(() => {}).then(onReady)
    const node = canvas.current
    if (!node) return
    node.width = img.naturalWidth
    node.height = img.naturalHeight
    const ctx = node.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const frame = ctx.getImageData(0, 0, node.width, node.height)
    const pixels = frame.data
    for (let i = 0; i < pixels.length; i += 4) {
      const a = pixels[i + 3]
      if (alpha === 'opaque') pixels[i + 3] = 255
      else if (a && a < 255) {
        for (let channel = i; channel < i + 3; channel++) pixels[channel] *= 255 / a
      }
    }
    ctx.putImageData(frame, 0, 0)
  }
  const convert = alpha && alpha !== 'straight'
  useLayoutEffect(() => { if (image.current?.complete) prepare() }, [alpha, src])
  return <>
    {cue.fit === 'blur' && <div className="blur-fill"><img src={src} alt=""/></div>}
    <img src={src} ref={image} alt="" style={convert ? { display: 'none' } : undefined}
      onLoad={prepare} onError={() => { onFailure?.(); onReady?.() }}/>
    {convert && <canvas ref={canvas}/>}
  </>
}

function Layer(props: PlaybackProps & { poster?:boolean }) {
  const { cue } = props
  const o:Options = cue.asset.options ?? defaults
  const [ratio, setRatio] = useState(0)
  function dimensions(w:number,h:number) {
    if (w && h) setRatio(w/h)
    props.onSize?.(w,h)
  }
  const [top,right,bottom,left] = o.crop ?? [0,0,0,0]
  const width = (100-left-right)/100
  const height = (100-top-bottom)/100
  const cropped = width < 1 || height < 1
  const rotate = o.rotation === 90 || o.rotation === 270
  const style = {
    transform: 'rotate(' + o.rotation + 'deg) scale(' + (o.flip_x ? -o.zoom : o.zoom) + ',' +
      (o.flip_y ? -o.zoom : o.zoom) + ')',
    ...(cropped && {
      '--crop-aspect':ratio * width / height,
      '--crop-width':width, '--crop-height':height,
      '--crop-left':left/100, '--crop-top':top/100,
      '--crop-x':o.align==='left'?0:o.align==='right'?1:.5,
      '--crop-y':o.align==='top'?0:o.align==='bottom'?1:.5,
      '--crop-inset':[top,right,bottom,left].map(v=>v+'%').join(' '),
      visibility:ratio ? undefined : 'hidden' as const,
    }),
    filter: [
      o.brightness !== 100 && 'brightness(' + o.brightness + '%)',
      o.contrast !== 100 && 'contrast(' + o.contrast + '%)',
      o.saturation !== 100 && 'saturate(' + o.saturation + '%)',
      o.blur && 'blur(' + o.blur + 'px)', o.hue && 'hue-rotate(' + o.hue + 'deg)', o.invert && 'invert(1)',
    ].filter(Boolean).join(' ') || undefined,
    '--media-position': o.align,
  }
  return <div className="media-backdrop" aria-hidden="true" data-media-id={cue.asset.id}
    data-fit={cue.fit ?? 'cover'} data-turn={rotate} data-crop={cropped && !!ratio} style={style}>
    {props.poster ? <>
      {cue.fit === 'blur' && (cue.asset.kind === 'image' || cue.asset.poster) &&
        <div className="blur-fill"><MediaPoster file={cue.asset} time={null}/></div>}
      <MediaPoster file={cue.asset} onSize={dimensions}/>
    </> : cue.asset.kind === 'video' ? <VideoLayer {...props} onSize={dimensions}/> : <Picture {...props} onSize={dimensions}/>}
  </div>
}

// Статичная плитка использует геометрию выхода без таймеров и запуска видео.
export function MediaThumbnail({ file, fit }: { file:MediaAsset; fit:MediaFit }) {
  return <div className="cue-stage media-thumbnail">
    <Layer key={mediaUrl(file)} poster cue={{asset:file,fit,start_ms:0,paused_ms:0}}/>
  </div>
}

function CueLayer({ cue, onStart, ...props }: PlaybackProps & { onStart: () => void }) {
  const o:Options = cue.asset.options ?? defaults
  const [now, setNow] = useState(showNow)
  const [ready, setReady] = useState(false)
  const [started, setStarted] = useState(false)
  const duration = cue.asset.kind === 'image' ? o.duration : length(o, !!cue.clip, o.duration).total
  const end = duration ? cue.start_ms + duration * 1000 : Infinity
  const stamp = cue.paused_ms ?? now
  const done = cue.finished || stamp >= end
  const due = stamp >= cue.start_ms

  useLayoutEffect(() => {
    const t = showNow()
    setNow(t)
    if (cue.paused_ms !== null) return
    const next = [cue.start_ms, end].find(time => Number.isFinite(time) && time > t)
    if (!next) return
    const timer = setTimeout(() => setNow(showNow()), next - t + 2)
    return () => clearTimeout(timer)
  }, [cue.start_ms, cue.paused_ms, end, due])

  // Повреждённый файл не удерживает прежний кадр бесконечно.
  useLayoutEffect(() => {
    const timer = setTimeout(() => setReady(true), 3000)
    return () => clearTimeout(timer)
  }, [])
  useLayoutEffect(() => { if (ready && due) setStarted(true) }, [ready, due])
  useLayoutEffect(() => { if (started) onStart() }, [started])

  return <div className="cue-in" data-transition={started ? o.transition : undefined}
    style={{ animationDuration: o.transition_ms + 'ms', visibility: started && due ? undefined : 'hidden' }}>
    <div className="cue-out" data-end={done ? o.end : undefined}
      style={{ animationDuration: o.transition_ms + 'ms' }}>
      <Layer {...props} cue={cue} onReady={() => setReady(true)}/>
    </div>
  </div>
}

/** Прежний фон играет, пока у нового не готов первый кадр, затем они растворяются друг в друге. */
export function MediaBackdrop({ cue, leaving = false, ...props }: PlaybackProps) {
  const key = cue.asset.id + mediaUrl(cue.asset)
  const root = useRef<HTMLDivElement>(null)
  const latest = useRef(cue)
  const finish = useRef(0)
  const [layers, setLayers] = useState([{ id: 0, key, cue }])
  const [cleared, setCleared] = useState(leaving)
  const current = layers[layers.length - 1]
  if (cleared !== leaving) {
    setCleared(leaving)
    // Снятый фон не возвращается под следующий материал.
    if (!leaving) setLayers([{ id: current.id + 1, key, cue }])
  } else if (current.key !== key) {
    setLayers([...layers.slice(0, -1), { ...current, cue: latest.current }].slice(-2)
      .concat({ id: current.id + 1, key, cue }))
  }
  useLayoutEffect(() => { latest.current = cue })
  useLayoutEffect(() => () => clearTimeout(finish.current), [current.id])

  function start() {
    const stage = root.current!
    const nodes = [...stage.children] as HTMLElement[]
    const next = nodes.pop()!
    const { transition, transition_ms } = cue.asset.options ?? defaults
    const mix = transition === 'cut' || transition === 'fade'
    const duration = transition === 'cut' ? softMedia : transition_ms
    const done = () => {
      delete stage.dataset.mixing
      setLayers(list => list.length > 1 ? list.slice(-1) : list)
    }
    if (transition === 'instant') return done()
    if (mix) {
      stage.dataset.mixing = 'true'
      for (const node of nodes) vanish(node, duration)
      appear(next, duration)
    }
    finish.current = window.setTimeout(done, duration + 30)
  }

  return <div className="cue-stage" ref={root}>
    {layers.map(layer => layer === current
      ? <CueLayer key={layer.id} {...props} cue={cue} onStart={start}/>
      : <CueLayer key={layer.id} cue={layer.cue} onStart={() => {}}/>)}
  </div>
}
