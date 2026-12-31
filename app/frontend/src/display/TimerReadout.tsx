import { showNow } from '../transport/showClock'
import { useEffect, useState, type ReactNode } from 'react'
import type { ShowTimer, TimerStyle } from '../protocol'

export const defaultTimerStyle: TimerStyle = { position: 'top-right', background: false, size: 4 }

export function clock(seconds: number) {
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60]
  if (seconds % 60) parts.push(seconds % 60)
  return parts.map(v => String(v).padStart(2, '0')).join(':')
}

export function timerStatus(timer: ShowTimer, now: number) {
  if (timer.ends_at_ms != null) return timer.ends_at_ms > now ? 'running' : 'finished'
  if (!timer.remaining_ms) return 'finished'
  return timer.paused_deadline_ms != null ? 'paused' : 'ready'
}

export function timerText(timer: ShowTimer, now: number) {
  if (timer.time_of_day != null && timerStatus(timer, now) === 'ready') return clock(timer.time_of_day)
  const ms = timer.ends_at_ms == null ? timer.remaining_ms : timer.ends_at_ms - now
  return durationText(Math.max(0, Math.ceil(ms / 1000)))
}

export function durationText(seconds: number) {
  const hours = Math.floor(seconds / 3600)
  const minutes = String(Math.floor(seconds / 60) % 60)
  return (hours ? hours + ':' + minutes.padStart(2, '0') : minutes) + ':' + String(seconds % 60).padStart(2, '0')
}

export function TimerDigits({ text, style = defaultTimerStyle, children }: {
  text: string; style?: TimerStyle; children?: ReactNode
}) {
  const point = style.offset
  const placement = point && { '--timer-x': point.x + '%', '--timer-y': point.y + '%' }
  return <div className="output-countdown" data-position={point ? 'free' : style.position}
    data-background={style.background} style={{ fontSize: style.size + 'cqw', ...placement }}>
    <strong>{text}{children}</strong>
  </div>
}

export function TimerReadout({ timer }: { timer: ShowTimer }) {
  const [, tick] = useState(0)
  const now = showNow()
  const running = timerStatus(timer, now) === 'running'
  useEffect(() => {
    if (!running) return
    const id = setInterval(() => tick(value => value + 1), 200)
    return () => clearInterval(id)
  }, [running])
  return <TimerDigits text={timerText(timer, now)} style={timer.style}/>
}
