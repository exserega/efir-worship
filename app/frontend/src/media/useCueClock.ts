import { showNow } from '../transport/showClock'
import { useEffect, useRef, type RefObject } from 'react'
import { defaults, length } from './options'
import type { MediaCue } from './types'

const late = 1.5

/** Ролик идёт собственным ходом. Перемотка нужна только при пуске, команде оператора и после сна компьютера. */
export function useCueClock(player: RefObject<HTMLMediaElement | null>, cue: MediaCue,
  dissolve?: RefObject<HTMLVideoElement | null>) {
  const played = useRef(0)
  const { start_ms, paused_ms, finished, clip } = cue
  const { start, stop, playback, count, seconds, rate, soft, soft_ms } = cue.asset.options ?? defaults

  useEffect(() => {
    const video = player.current!
    const first = dissolve?.current
    let timer = 0
    let cycle = 0
    let lag = 0
    let attached = false
    let before = video.currentTime

    // Место в показе по часам. Длительность известна только после загрузки заголовка.
    function clock() {
      const { period, total } = length({ ...defaults, start, stop, playback, count, seconds, rate }, !!clip, video.duration)
      const elapsed = ((paused_ms ?? showNow()) - start_ms) / 1000
      return { period, total, elapsed: finished ? Math.max(elapsed, total) : elapsed }
    }
    function place(t: number, period: number) {
      cycle = Math.floor(t / period)
      const position = start + (t - cycle * period) * rate
      if (Math.abs(video.currentTime - position) > .001) video.currentTime = before = position
    }
    function attach() {
      const { period, total, elapsed } = clock()
      const t = Math.max(0, Math.min(elapsed, total - .001))
      const inside = (video.currentTime - start) / rate
      cycle = Math.max(0, Math.round((t - inside) / period))
      const gap = t - cycle * period - inside
      const fresh = !played.current && elapsed >= 0 && elapsed < late && paused_ms === null
      // Первый показ начинаем с первого кадра: загрузка не съедает начало ролика.
      if (fresh) place(0, period)
      else if (Math.abs(gap) > (paused_ms === null || played.current === start_ms ? .5 : .02)) place(t, period)
      attached = true
      lag = elapsed - cycle * period - (video.currentTime - start) / rate
    }
    function sync() {
      clearTimeout(timer)
      if (!Number.isFinite(video.duration) || !video.duration) return
      const { period, total, elapsed } = clock()
      if (!(period > 0)) return
      wrapped()
      if (video.playbackRate !== rate) video.playbackRate = rate
      if (!attached) attach()
      const whole = !start && !soft && (!stop || stop > video.duration - .05)
      let own = cycle * period + (video.currentTime - start) / rate
      const settled = !video.seeking && video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA
      if (elapsed > total + late && own < total - .02) {
        place(total - .001, period)
        own = total
      } else if (settled && paused_ms === null && elapsed >= 0 && elapsed < total) {
        // Постоянная разница в доли секунды не видна. Скачок означает сон компьютера или долгую подгрузку.
        if (Math.abs(elapsed - own - lag) > late) {
          place(elapsed, period)
          own = elapsed
          lag = 0
        } else lag = elapsed - own
      }
      const run = paused_ms === null && elapsed >= 0 && own < total - .012
      const repeats = (cycle + 1) * period < total - .001
      const remaining = Math.max(0, (cycle + 1) * period - own)
      video.loop = whole && repeats
      if (run && !whole && repeats && !video.seeking && (video.ended || remaining < .012)) {
        cycle += 1
        video.currentTime = start
      }
      if (run && video.paused) void video.play().catch(() => {})
      else if (!run) video.pause()
      if (run) played.current = start_ms
      let interval = 200
      if (first) {
        const blend = Math.min(soft_ms / 1000, period)
        first.style.opacity = String(!run || !repeats ? 0 : video.seeking && cycle ? 1 : Math.max(0, 1 - remaining / blend))
        if (remaining < blend + .2) interval = 16
      }
      if (!run && elapsed >= 0) interval = 200
      else if (elapsed < 0) interval = Math.min(interval, -elapsed * 1000)
      else if (!whole || !repeats) interval = Math.min(interval, remaining * 1000 / 2)
      if (run || paused_ms === null && elapsed < total + late) timer = window.setTimeout(sync, Math.max(8, interval))
    }
    // Встроенный повтор возвращает время к нулю без нашей команды.
    function wrapped() {
      if (video.loop && video.currentTime < before - .05) cycle += 1
      before = video.currentTime
    }
    function placed() {
      wrapped()
      sync()
    }
    function advance() { before = video.currentTime }
    if (video.readyState >= HTMLMediaElement.HAVE_METADATA) sync()
    video.addEventListener('loadedmetadata', sync)
    video.addEventListener('timeupdate', advance)
    video.addEventListener('seeking', wrapped)
    video.addEventListener('seeked', placed)
    video.addEventListener('ended', sync)
    return () => {
      clearTimeout(timer)
      video.removeEventListener('loadedmetadata', sync)
      video.removeEventListener('timeupdate', advance)
      video.removeEventListener('seeking', wrapped)
      video.removeEventListener('seeked', placed)
      video.removeEventListener('ended', sync)
    }
  }, [start_ms, paused_ms, clip, finished, start, stop, playback, count, seconds, rate, soft, soft_ms])
}
