import { uiText } from '../i18n.ts'
import { ClipControls, type ClipEdit } from './ClipControls'
import { useAudioClip } from './useAudioClip'
import { useEffect, useImperativeHandle, useRef, useState, type RefObject } from 'react'
import { readAudioBuffer } from '../transport/http'
import { usePreviewOutput } from './usePreviewOutput'
import { mediaUrl, type MediaAsset } from './types'
import { timecode } from './FileInfo'
import { PlaybackControls } from './PlaybackControls'

// Ограничиваем декодирование для обзора. Длинные записи можно слушать и перематывать потоком.
async function waveform(url: string, signal: AbortSignal) {
  const data = await readAudioBuffer(url, signal)
  const decoder = new OfflineAudioContext(1, 1, 8000)
  const audio = await decoder.decodeAudioData(data)
  if (signal.aborted) return
  const peaks = new Float32Array(500)
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const data = audio.getChannelData(channel)
    for (let i = 0; i < data.length; i++) {
      const bin = Math.floor(i * peaks.length / data.length)
      peaks[bin] = Math.max(peaks[bin], Math.abs(data[i]))
    }
  }
  const scale = 46 / Math.max(.05, ...peaks)
  return Array.from(peaks, (peak, i) => {
    const h = Math.max(.5, Math.round(peak * scale))
    return 'M' + (i * 2 + 1) + ' ' + (50 - h) + 'v' + (h * 2)
  }).join('')
}

export function AudioPreview({ file, options, set, failed, duration, stopMusic, leaving, jump, capture }: ClipEdit & {
  stopMusic?: () => void; leaving: boolean
  capture:RefObject<(() => number) | null>
  jump:RefObject<((at:number)=>void)|null>
  file: MediaAsset; failed: () => void; duration: (seconds: number) => void
}) {
  const ref = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [end, setEnd] = useState(0)
  const [path, setPath] = useState<string>()
  const url = mediaUrl(file)
  useAudioClip(ref,options,undefined,true)
  useImperativeHandle(capture,()=>()=>{
    ref.current?.pause()
    const at=ref.current?.currentTime ?? position
    setPosition(at)
    return at
  })
  useImperativeHandle(jump,()=>at=>{ref.current?.pause(); seek(at)})
  const { controls, toggle, blocked } = usePreviewOutput(ref, options.volume, leaving, stopMusic)

  useEffect(() => {
    const audio = ref.current!
    return () => audio.pause()
  }, [])
  useEffect(() => {
    if (!end || end > 600 || file.size > 32 * 1048576) return
    const request = new AbortController()
    void waveform(url, request.signal).then(setPath).catch(() => {})
    return () => request.abort()
  }, [end, url, file.size])

  function seek(seconds: number) {
    const audio = ref.current!
    audio.pause()
    audio.currentTime = Math.min(end, Math.max(0, seconds))
    setPosition(audio.currentTime)
  }
  const percent = (end ? position / end * 100 : 0) + '%'
  return <section className="cue-preview audio-preview">
    <audio src={url} muted ref={ref} preload="metadata" onError={failed}
      onPlaying={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onTimeUpdate={e => setPosition(e.currentTarget.currentTime)}
      onLoadedMetadata={e => {
        const seconds = e.currentTarget.duration
        if (!Number.isFinite(seconds) || seconds <= 0) return failed()
        setEnd(seconds)
        duration(seconds)
      }}/>
    {controls}
    {path && <div className="audio-wave" aria-hidden="true" onClick={event => {
      const rect = event.currentTarget.getBoundingClientRect()
      seek((event.clientX - rect.left) / rect.width * end)
    }}>
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
        <path d={path} stroke="currentColor" strokeWidth="1.6"/>
      </svg>
      <i style={{ left: percent }}/>
    </div>}
    <div className="cue-scrub">
      <ClipControls options={options} set={set} seek={at=>{ref.current?.pause(); seek(at)}} read={()=>{
        ref.current?.pause()
        return ref.current?.currentTime ?? position
      }}/>
      <input type="range" aria-label={uiText("Позиция прослушивания")} min="0" max={end} step="any" disabled={!end}
        style={{ backgroundSize: percent + ' 5px, 100% 5px' }} value={position} aria-valuetext={timecode(position)}
        onChange={e => seek(e.target.valueAsNumber)}
        onKeyDown={e => { if (e.code === 'Space') { e.preventDefault(); toggle() } }}/>
      <div className="cue-transport">
        <output>{timecode(Math.round(position*1000)/1000)}</output>
        <PlaybackControls enabled={!!end && !blocked} playing={playing} toggle={toggle}
          skip={delta => seek(ref.current!.currentTime + delta)} first={() => seek(options.start)} last={() => seek(options.stop || end)}/>
        <output>−{timecode(Math.max(0, end - position))}</output>
      </div>
    </div>
  </section>
}
