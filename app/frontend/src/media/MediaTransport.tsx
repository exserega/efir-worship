import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import type { MusicState } from './types'
import { Monitor, Music2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useRoute } from '../settings/audioRoutes'
import { defaults, length } from './options'
import { PlayerControls } from './PlayerControls'
import type { MediaCue } from './types'

interface Props {
  compact?: boolean
  cue: MediaCue
  duration: number
  enabled: boolean
  unavailable?: string
  destination: string
  soundOff?: string
  music?: MusicState
  useMusic: boolean
  select: (value: 'audio' | 'video') => void
  onSeek: (position: number) => void
  onOperation: (action: 'pause' | 'resume' | 'restart' | 'stop') => void
}

const musicLabels = { starting:uiText("Запуск…"), playing:uiText("Играет"), paused:uiText("Пауза"), stopped:uiText("Стоп") }

export function MediaTransport({ compact, cue, duration, enabled, destination, unavailable, soundOff, music, useMusic,
  select, onOperation, onSeek }: Props) {
  const [now, setNow] = useState(() => showNow())
  const { muted, volume } = useRoute('video')
  const paused = cue.paused_ms !== null
  const options = cue.asset.options ?? defaults
  const { period, total } = length(options, !!cue.clip, duration || options.duration)
  const limit = period > 0 ? Number.isFinite(total) ? total : period : 0
  const elapsed = Math.max(0, ((cue.paused_ms ?? now) - cue.start_ms) / 1000)
  const position = !limit ? 0 : Number.isFinite(total) ? Math.min(elapsed, total) : elapsed % period
  const ended = !!cue.finished || (limit > 0 && elapsed >= total)
  useEffect(() => {
    setNow(showNow())
    if (paused || cue.finished) return
    const interval = window.setInterval(() => setNow(showNow()), 250)
    return () => window.clearInterval(interval)
  }, [paused, cue.start_ms, cue.finished])

  const toggle = ended ? uiText("Повторить ролик") : paused ? uiText("Продолжить ролик") : uiText("Приостановить ролик")
  const status = unavailable ?? (ended ? uiText("Завершено") : paused ? uiText("Пауза") : now < cue.start_ms ? uiText("Ожидание") : uiText("Идёт"))
  const quiet = soundOff ?? (options.volume === 0 ? uiText("Звук отключён в свойствах") : undefined)
  const detail = [destination, !cue.clip && uiText("Фон"), quiet ?? ((muted || !volume) && uiText("Без звука"))]
    .filter(Boolean).join(' · ')

  return <>
    {music && <div className="transport-choice" role="group" aria-label={uiText("Проигрыватель")}>
      <button type="button" aria-label={uiText("Управление музыкой")} aria-pressed={useMusic} onClick={() => select('audio')}>
        <Music2 size={14}/>{uiText("Музыка")}<span>{musicLabels[music]}</span>
      </button>
      <button type="button" aria-label={uiText("Управление видео")} aria-pressed={!useMusic} onClick={() => select('video')}>
        <Monitor size={14}/>{uiText("Видео")}<span>{status}</span>
      </button>
    </div>}
    {!useMusic && <div className="media-transport" role="group" aria-label={uiText("Управление роликом на выбранном выходе")}>
      <PlayerControls compact={compact} bus="video" title={cue.asset.name} status={status} detail={detail}
        soundOff={unavailable ?? quiet}
        playing={!unavailable && !ended && !paused} enabled={enabled} duration={limit} position={position}
        toggleLabel={toggle} toggle={() => onOperation(ended ? 'restart' : paused ? 'resume' : 'pause')}
        stop={() => onOperation('stop')} restart={() => onOperation('restart')} seek={onSeek}/>
    </div>}
  </>
}
