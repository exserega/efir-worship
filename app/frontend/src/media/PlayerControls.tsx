import { uiText } from '../i18n.ts'
import { ArrowRightToLine, AudioLines, Monitor, RotateCcw, Square, Volume1, Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { changeRoute, useRoute, type Bus } from '../settings/audioRoutes'
import { Glyph } from './PlaybackControls'
import './audio-player.css'

type Props = {
  compact?: boolean
  bus: Bus
  title: string
  status: string
  detail?: string
  playing: boolean
  enabled: boolean
  soundOff?: string
  position: number
  duration: number
  toggleLabel: string
  toggle: () => void
  stop: () => void
  restart: () => void
  seek: (seconds: number) => void
}

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function PlayingMark() {
  return <span className="playing-mark" aria-hidden="true"><i/><i/><i/><i/></span>
}

function VolumeControl({ bus, reason }: { bus: Bus; reason?: string }) {
  const { volume, muted } = useRoute(bus)
  const quiet = !!reason || muted || !volume
  const Icon = quiet ? VolumeX : volume < 50 ? Volume1 : Volume2
  const label = reason || (muted ? uiText("Включить") : uiText("Выключить")) + uiText(" звук ") + (bus === 'music' ? uiText("музыки") : uiText("роликов"))
  return <div className="audio-volume" data-muted={quiet && !reason} title={reason}>
    <button type="button" title={label} aria-label={label} disabled={!!reason}
      onClick={() => changeRoute(bus, { muted: !muted })}><Icon size={17}/></button>
    <input type="range" min={0} max={100} value={reason ? 0 : volume} disabled={!!reason}
      aria-label={bus === 'music' ? uiText("Громкость аудио") : uiText("Громкость роликов")}
      title={reason || volume + '%'} aria-valuetext={reason || volume + '%'}
      style={{ backgroundSize: (reason ? 0 : volume) + '% 3px, 100% 3px' }}
      onChange={e => changeRoute(bus, { volume: e.currentTarget.valueAsNumber })}/>
    <span>{reason ? '—' : volume + '%'}</span>
  </div>
}

export function PlayerControls(props: Props) {
  const { bus, title, playing, enabled, position, duration, toggleLabel, status, detail } = props
  const video = bus === 'video'
  const [drag, setDrag] = useState<number>()
  const current = Math.max(0, Math.min(drag ?? position, duration))
  const canSeek = enabled && duration > 0
  const stopLabel = video ? uiText("Остановить ролик") : uiText("Остановить аудио")
  const restartLabel = video ? uiText("Начать ролик сначала") : uiText("Начать дорожку сначала")
  const finish = uiText("Последние 10 секунд")
  function seek(value: number) {
    if (canSeek) props.seek(Math.min(duration, Math.max(0, value)))
    setDrag(undefined)
  }
  const play = <button className="music-toggle" disabled={!enabled} type="button" title={toggleLabel}
    aria-label={toggleLabel} onClick={props.toggle}><Glyph name={playing ? 'pause' : 'play'}/></button>
  const stop = <button className="player-stop" type="button" id={video ? 'stop-video' : 'stop-music'}
    disabled={!enabled} title={stopLabel} aria-label={stopLabel} onClick={props.stop}>
    <Square size={15} fill="currentColor"/>
  </button>
  const info = <div className="music-info">
    <p className="audio-track-title" title={title}>{title}</p>
    <div className="music-state" title={[status, detail].filter(Boolean).join(' · ')}>
      {playing && <PlayingMark/>}
      <span>{status}</span>
      {detail && <small>{detail}</small>}
    </div>
  </div>
  const volume = <VolumeControl bus={bus} reason={props.soundOff}/>
  const restart = <button type="button" disabled={!canSeek} title={restartLabel} aria-label={restartLabel}
    onClick={props.restart}><RotateCcw size={16}/></button>
  const back = <button type="button" disabled={!canSeek} title={uiText("Назад на 15 секунд")} aria-label={uiText("Назад на 15 секунд")}
    onClick={() => seek(current - 15)}>{props.compact ? '−15' : <Glyph name="back"/>}</button>
  const slider = <input type="range" aria-label={video ? uiText("Позиция в ролике") : uiText("Позиция дорожки")}
    aria-valuetext={clock(current) + uiText(" из ") + clock(duration)} min={0} max={duration || 1}
    step={0.1} value={current} disabled={!canSeek}
    style={{ backgroundSize: (duration ? 100 * current / duration : 0) + '% 4px, 100% 4px' }}
    onPointerDown={e => { if (e.button === 0) setDrag(current) }}
    onChange={e => drag === undefined ? seek(e.currentTarget.valueAsNumber) : setDrag(e.currentTarget.valueAsNumber)}
    onPointerUp={e => { if (e.button === 0) seek(e.currentTarget.valueAsNumber) }}
    onPointerCancel={() => setDrag(undefined)} onBlur={() => setDrag(undefined)}/>
  const forward = <button type="button" disabled={!canSeek} title={uiText("Вперёд на 15 секунд")} aria-label={uiText("Вперёд на 15 секунд")}
    onClick={() => seek(current + 15)}>{props.compact ? '+15' : <Glyph name="forward"/>}</button>
  const elapsed = <span title={uiText("Прошло · ") + clock(current)}>{clock(current)}</span>
  const left = <span title={uiText("Осталось · ") + clock(duration - current) + uiText(" из ") + clock(duration)}>
    −{clock(Math.max(0, Math.floor(duration) - Math.floor(current)))}
  </span>

  const skipToEnd = <button type="button" disabled={!canSeek} title={finish} aria-label={finish}
    onClick={() => seek(duration - 10)}><ArrowRightToLine size={13}/>10</button>
  const TrackIcon = video ? Monitor : AudioLines
  if (props.compact) return <div className="player-controls side-player" data-playing={playing}>
    <div className="audio-controls">
      <TrackIcon className="track-mark" size={17}/>
      {info}
      <div className="track-duration" title={uiText("Осталось · ") + clock(duration - current)}>{elapsed} / {video ? left : clock(duration)}</div>
      {video && skipToEnd}
    </div>
    <div className="audio-scrub">{slider}</div>
    <div className="track-controls">{stop}{restart}{back}{play}{forward}{volume}</div>
  </div>
  return <div className="player-controls" data-playing={playing}>
    <div className="audio-controls">{play}{stop}{info}{volume}</div>
    <div className="audio-scrub">
      {restart}{back}{elapsed}{slider}{left}{forward}
      {skipToEnd}
    </div>
  </div>
}
