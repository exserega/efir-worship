import { uiText } from '../i18n.ts'
import { useAudioClip } from './useAudioClip'
import { Square } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { mediaUrl, type MusicState } from './types'
import { usePlayback } from '../settings/usePlayback'
import { useRoute } from '../settings/audioRoutes'
import type { useAudioQueue } from './useAudioQueue'
import { PlayerControls, PlayingMark } from './PlayerControls'

type Queue = ReturnType<typeof useAudioQueue>

export function EffectStatus({ queue }: { queue: Queue }) {
  const { effects, pending } = queue
  if (pending) return <div className="effect-status">
    <span role="status">{uiText("Отложенный запуск · ")}{pending.asset.name}</span>
    <button type="button" onClick={queue.cancelPending}>{uiText('Отменить', 'cancel')}</button>
  </div>
  if (!effects.length) return null
  const names = effects.map(e => e.asset.name).join(', ')
  return <div className="effect-status">
    <PlayingMark/>
    <span role="status" title={names}>{effects.length === 1 ? uiText("Эффект") : uiText("Эффекты · ") + effects.length} — {names}</span>
    <button type="button" title={uiText("Остановить эффекты")} aria-label={uiText("Остановить эффекты")} onClick={queue.stopEffects}>
      <Square size={12} fill="currentColor"/>{uiText(" Стоп")}
    </button>
  </div>
}

export function AudioPlayer({ compact, cue, state, onState, onElement, onEnded, onStop }: {
  compact: boolean
  cue: Queue['track']
  onElement: (element: HTMLAudioElement | null) => void
  onEnded: () => void
  onStop: () => void
  state: MusicState
  onState: (state: MusicState) => void
}) {
  const track = cue?.asset
  const player = useRef<HTMLAudioElement>(null)
  const starting = state === 'starting'
  const playing = state === 'playing'
  const [duration, setDuration] = useState(0)
  const [position, setPosition] = useState(0)
  const [error, setError] = useState('')
  const { muted, volume } = useRoute('music')
  const {start=0, stop=0, rate=1} = track?.options ?? {}
  const length = Math.max(0, ((stop || duration)-start)/rate)
  const offset = Math.min(length, Math.max(0, (position-start)/rate))
  const loop = track?.options?.audio_playback === 'loop'
  const auto = track?.options?.audio_playback === 'next'
  const next = auto && cue?.rest[0]?.file ? cue.rest[0].name : ''
  const quiet = muted || !volume || track?.options?.volume === 0
  const status = !track ? uiText("Выберите дорожку") : starting ? uiText("Запуск…") : playing ? quiet ? uiText("Без звука") : uiText("Играет") :
    offset >= length && length ? uiText("Завершено") : offset ? uiText("Пауза") : uiText("Остановлено")
  const detail = next ? uiText("Далее · ") + next : auto ? uiText("Конец списка") : loop ? uiText("Повтор") : track ? uiText("Музыка") : ''

  useAudioClip(player,track?.options,()=>{updatePlaying(false); onEnded()})
  const connection = usePlayback(player, 'music', true, (track?.options?.volume ?? 100) / 100, 'metered')

  // Keep the element and its routed graph alive across cues. React changes
  // src only for a different file. Re-selecting the same row just seeks.
  useLayoutEffect(() => {
    const audio = player.current
    if (!audio || !cue) return
    setPosition(start)
    setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)
    if (audio.currentTime !== start) audio.currentTime = start
    setError('')
    if (audio.paused) onState('starting')
  }, [cue?.id])
  // Load the file while the device opens, but keep the clock at the start.
  // Stop, pause and a newer cue supersede a pending request.
  useLayoutEffect(() => {
    const audio = player.current
    if (!audio || !starting || connection === 'opening') return
    if (connection === 'failed') {
      onState('stopped')
      setError(uiText("Аудиовыход недоступен. Проверьте устройство в настройках."))
      return
    }
    let active = true
    setError('')
    void audio.play().catch((failure: Error) => {
      if (!active || failure.name === 'AbortError') return
      onState('stopped')
      setError(uiText("Не удалось запустить дорожку."))
    })
    return () => { active = false }
  }, [cue?.id, starting, connection, onState])

  useEffect(() => {
    const audio = player.current
    if (!audio) return
    onElement(audio)
    return () => { audio.pause(); onState('stopped'); onElement(null) }
  }, [onState, onElement])

  function updatePlaying(value: boolean) {
    const audio = player.current
    onState(value ? 'playing' : audio && audio.currentTime > start && audio.currentTime < (stop || audio.duration) && !audio.ended && !audio.error ? 'paused' : 'stopped')
  }

  function toggle() {
    const audio = player.current
    if (!audio) return
    if (starting || !audio.paused) {
      audio.pause()
      updatePlaying(false)
    } else onState('starting')
  }

  function seek(seconds: number) {
    if (!player.current) return
    player.current.currentTime = start + Math.min(length, Math.max(0, seconds)) * rate
    setPosition(player.current.currentTime)
  }

  const action = playing || starting ? uiText("Пауза") : uiText("Играть")
  return <div className="audio-player" role="group" aria-label={uiText("Управление музыкой на пульте")}>
    {track && <audio ref={player} muted src={mediaUrl(track)} preload="auto"
      onDurationChange={event => {
        const seconds = event.currentTarget.duration
        setDuration(Number.isFinite(seconds) ? seconds : 0)
      }} onTimeUpdate={event => setPosition(event.currentTarget.currentTime)}
      onSeeked={e => { if (!starting && e.currentTarget.paused) updatePlaying(false) }}
      onPlaying={e => { if (!e.currentTarget.paused) updatePlaying(true) }} onPause={e => { if (e.currentTarget.paused) updatePlaying(false) }}
      onError={() => { updatePlaying(false); setError(uiText("Дорожка недоступна. Проверьте файл в медиатеке.")) }}/>}
    <PlayerControls compact={compact} bus="music" title={track?.name ?? uiText("Музыка")} status={status} detail={detail}
      playing={playing || starting} enabled={!!track} position={offset} duration={length}
      toggleLabel={action} toggle={() => void toggle()} stop={onStop} seek={seek} restart={() => seek(0)}/>
    {error && <p className="audio-error" role="alert">{error}</p>}
  </div>
}
