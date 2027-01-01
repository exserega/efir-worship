import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { CropFrame } from './CropFrame'
import { ClipControls, type ClipEdit } from './ClipControls'
import { PlaybackControls } from './PlaybackControls'
import { length, type Options } from './options'
import type { MediaAsset, MediaFit } from './types'
import { MediaBackdrop } from './MediaBackdrop'
import { timecode, type Details } from './FileInfo'

interface Props extends ClipEdit {
  result: HTMLDivElement | null
  crop:number[] | null
  changeCrop:(crop:number[])=>void
  jump: RefObject<((at:number)=>void) | null>
  file: MediaAsset
  options: Options
  fit: MediaFit
  duration: (seconds: number) => void
  size: (size: string) => void
  failed: () => void
  details?: Details
  capture: RefObject<(() => number) | null>
}

function frameIndex(times: number[], seconds: number) {
  let lo = 0, hi = times.length
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2)
    if (times[mid] <= seconds + .00001) lo = mid
    else hi = mid
  }
  return lo
}

export function InspectorPreview({ file, options, fit, duration, size, failed, details, capture, set, jump, crop, changeCrop, result }: Props) {
  const video = file.kind === 'video'
  const [ratio, setRatio] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const [start, setStart] = useState(showNow)
  const [paused, setPaused] = useState<number | null>(start)
  const [now, setNow] = useState(showNow)
  const { period, total } = length(options, options.foreground, options.duration)
  const elapsed = Math.max(0, ((paused ?? now) - start) / 1000)
  const ended = elapsed >= total
  const playing = paused === null && !ended
  const [cursor, move] = useState(options.start)
  const position = paused !== null ? cursor : period > 0 ? options.start + Math.min(elapsed, total - .001) % period * options.rate : 0
  const end = options.duration
  const out = options.stop || end
  const fps = video ? details?.fps : undefined
  const times = details?.timestamps
  const canStep = !!(fps || times?.length)
  const clock = () => playing ? stage.current?.querySelector('video')?.currentTime ?? position : position

  function seek(seconds: number) {
    const target = Math.max(0, Math.min(end, seconds))
    move(target)
    const t = showNow()
    setStart(t - (target - options.start) * 1000 / options.rate)
    setPaused(t)
    return target
  }

  function step(delta: number) {
    const t = clock()
    if (times?.length) {
      const index = Math.max(0, Math.min(times.length - 1, frameIndex(times, t) + delta))
      const at = times[index]
      seek(at + Math.min(.001, ((times[index + 1] ?? end) - at) / 4))
    } else if (fps) seek((Math.floor(t * fps + .0001) + delta + .02) / fps)
  }

  function toggle() {
    if (playing) seek(clock())
    else {
      const t = showNow()
      setStart(ended || position < options.start || position >= out - .0011 ? t : t - (position-options.start) * 1000/options.rate)
      setNow(t)
      setPaused(null)
    }
  }

  useImperativeHandle(jump, () => seek)
  useImperativeHandle(capture, () => () => seek(clock()))
  useEffect(() => {
    if (!video || !playing) return
    const timer = window.setInterval(() => setNow(showNow()), 32)
    return () => window.clearInterval(timer)
  }, [video, playing])

  const renderOptions:Options = {
    ...options, transition:'instant', soft:playing && options.soft, delay:0,
    ...(paused!==null && video && {start:0,stop:0,rate:1,playback:'once',end:'hold'}),
  }
  const timing = {clip:options.foreground, start_ms:paused!==null && video ? paused-Math.min(cursor,Math.max(0,end-.001))*1000 : start, paused_ms:paused}
  const original:Options = {...renderOptions, crop:null, zoom:1, align:'center', rotation:0, flip_x:false, flip_y:false,
    blur:0, hue:0, brightness:100, contrast:100, saturation:100, invert:false}
  return <section className="cue-preview">
    {crop && result && createPortal(<MediaBackdrop cue={{...timing,fit,
      asset:{...file,options:{...renderOptions,crop}}}}/>,result)}
    <div className="cue-sample" ref={stage}>
      <MediaBackdrop cue={{...timing,fit:crop?'contain':fit,asset:{...file,options:crop?original:renderOptions}}}
        onSize={(w,h)=>{setRatio(w/h); size(w+' × '+h)}} onFailure={failed}
        onDuration={(_, seconds) => duration(seconds)}/>
      {crop && ratio>0 && <CropFrame crop={crop} ratio={ratio} change={changeCrop}/>}
    </div>
    {video && <div className="cue-scrub">
      <ClipControls options={options} fps={fps} set={set} read={()=>seek(clock())} seek={seek}/>
      <input type="range" aria-label={uiText("Кадр предпросмотра")} value={position}
        style={{ backgroundSize: (end ? position / end * 100 : 0) + '% 5px, 100% 5px' }}
        min={0} max={end} step="any" aria-valuetext={timecode(position)}
        onKeyDown={e => {
          if (canStep && ['ArrowRight', 'ArrowLeft'].includes(e.key)) {
            e.preventDefault()
            step(e.key === 'ArrowRight' ? 1 : -1)
          } else if (e.code === 'Space') { e.preventDefault(); toggle() }
        }}
        onChange={event => seek(event.target.valueAsNumber)}/>
      <div className="cue-transport">
        <output title={timecode(position,fps)}>{timecode(Math.round(position*1000)/1000)}</output>
        <PlaybackControls enabled={!!end} playing={playing} canStep={canStep} toggle={toggle}
          step={step} skip={seconds => seek(clock() + seconds)}
          first={() => seek(options.start)} last={() => seek(out)}/>
        <output>−{timecode(end - position)}</output>
      </div>
    </div>}
  </section>
}
