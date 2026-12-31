import { useEffect, useRef } from 'react'
import { usePlayback } from '../settings/usePlayback'
import type { PlaybackProps } from './MediaBackdrop'
import { defaults } from './options'
import { mediaUrl } from './types'
import { useCueClock } from './useCueClock'

// Размываем уменьшенную копию кадра. Полноэкранный фильтр на каждом кадре отнимал кадры у самого ролика.
function useBlur(player: React.RefObject<HTMLVideoElement | null>, enabled: boolean) {
  const backdrop = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const video = player.current
    const canvas = backdrop.current
    const context = canvas?.getContext('2d', {alpha:false})
    if (!video || !canvas || !context) return
    let pending = 0
    let painted = 0
    function paint() {
      if (!video || !canvas || !context || video.readyState < 2 || !video.videoWidth) return
      const screen = canvas.clientWidth / canvas.clientHeight
      const shape = video.videoWidth / video.videoHeight
      // Кадр закрывает экран целиком, поля не видны.
      if (Math.abs(shape / screen - 1) < .005 && !canvas.closest('[data-crop=true]')) return
      const ratio = Math.min(1, 256 / Math.max(video.videoWidth,video.videoHeight))
      const width = Math.max(1,Math.round(video.videoWidth*ratio))
      const height = Math.max(1,Math.round(video.videoHeight*ratio))
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height }
      context.filter = 'blur(' + (.014 * Math.min(width, height * screen)).toFixed(2) + 'px)'
      context.drawImage(video, 0, 0, width, height)
      painted = performance.now()
    }
    function frame() {
      // Полям хватает 30 обновлений в секунду при любом исходнике.
      if (performance.now() - painted > 28) paint()
      if (video) pending = video.requestVideoFrameCallback(frame)
    }
    frame()
    const resized = new ResizeObserver(paint)
    resized.observe(canvas)
    video.addEventListener('seeked', paint)
    video.addEventListener('loadeddata', paint)
    return () => {
      resized.disconnect()
      video.cancelVideoFrameCallback(pending)
      video.removeEventListener('seeked',paint)
      video.removeEventListener('loadeddata',paint)
    }
  }, [enabled])
  return backdrop
}

export function VideoLayer({ cue, audience, onDuration, onSize, onFailure, onReady }: PlaybackProps) {
  const player = useRef<HTMLVideoElement>(null)
  const dissolve = useRef<HTMLVideoElement>(null)
  const backdrop = useBlur(player, cue.fit === 'blur')
  const o = cue.asset.options ?? defaults
  usePlayback(player, 'video', !!audience, o.volume / 100)
  const { start, soft } = o
  useCueClock(player, cue, dissolve)
  useEffect(() => {
    if (dissolve.current && Number.isFinite(start)) dissolve.current.currentTime = start
  }, [start, soft])

  function drawn(event: React.SyntheticEvent<HTMLVideoElement>) {
    const video = event.currentTarget
    if (!video.seeking && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) onReady?.()
  }

  return <>{cue.fit === 'blur' && <div className="blur-fill"><canvas ref={backdrop}/></div>}
    <video ref={player} src={mediaUrl(cue.asset)} muted playsInline preload="auto"
      onLoadedData={drawn} onSeeked={drawn} onError={() => { onFailure?.(); onReady?.() }}
      onLoadedMetadata={e => {
        const video = e.currentTarget
        onSize?.(video.videoWidth, video.videoHeight)
        if (Number.isFinite(video.duration)) onDuration?.(cue.asset.id, video.duration)
      }}/>
    {soft && <video className="cue-dissolve" ref={dissolve} src={mediaUrl(cue.asset)} muted playsInline
      preload="auto" onLoadedMetadata={e => { e.currentTarget.currentTime = start }}/>}
  </>
}
