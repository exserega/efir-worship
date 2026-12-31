import { useLayoutEffect, useRef, type RefObject } from 'react'
import { defaults, type Options } from './options'

// Одна временная шкала для предпросмотра, музыки и звуковых эффектов.
export function useAudioClip(ref:RefObject<HTMLAudioElement | null>, options:Options | null | undefined,
  ended?:()=>void, preview=false) {
  const {start,stop,rate,audio_playback} = options ?? defaults
  const latest = useRef(ended)
  latest.current = ended
  const loop = audio_playback === 'loop'
  useLayoutEffect(() => {
    const audio = ref.current
    if (!audio) return
    let timer = 0
    let finished = false
    function sync(event?:Event) {
      clearTimeout(timer)
      if (!audio || finished || audio.seeking || (audio.ended && event?.type !== 'ended')) return
      if (audio.ended || (stop && audio.currentTime >= stop && !audio.paused)) {
        if (loop) {
          audio.currentTime = start
          if (audio.paused) void audio.play().catch(()=>{})
        } else {
          finished = true
          audio.pause()
          latest.current?.()
        }
        return
      }
      if (audio.paused) return
      if (audio.currentTime < start - .001) audio.currentTime = start
      if (stop) timer = window.setTimeout(sync, Math.max(5, (stop-audio.currentTime)*1000/rate))
    }
    function begin() {
      if (!audio) return
      if (audio.currentTime < start || (stop && audio.currentTime >= stop)) audio.currentTime = start
      finished = false
      sync()
    }
    function prepare() {
      if (!audio) return
      audio.playbackRate = rate
      if (!preview && audio.currentTime < start) audio.currentTime = start
      sync()
    }
    audio.loop = loop && !start && !stop
    audio.defaultPlaybackRate = rate
    if (audio.readyState >= 1) prepare()
    audio.addEventListener('loadedmetadata', prepare)
    audio.addEventListener('play', begin)
    const events = ['playing','timeupdate','seeked','pause','ended']
    for (const type of events) audio.addEventListener(type,sync)
    return () => {
      clearTimeout(timer)
      audio.removeEventListener('play', begin)
      audio.removeEventListener('loadedmetadata', prepare)
      for (const type of events) audio.removeEventListener(type,sync)
    }
  },[ref, start, stop, rate, loop, preview])
}
