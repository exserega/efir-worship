import { useRef } from 'react'
import type { State } from '../protocol'
import { usePlayback } from '../settings/usePlayback'
import { mediaUrl, type MediaCue } from './types'
import { useCueClock } from './useCueClock'

/** Окно зала показывает программу и само ведёт звук ролика. */
export function hallLive(state: State) {
  return state.armed && state.outputs.audience.enabled
}

function CueSound({ cue }: { cue: MediaCue }) {
  const player = useRef<HTMLAudioElement>(null)
  usePlayback(player, 'video', true, (cue.asset.options?.volume ?? 100) / 100)
  useCueClock(player, cue)
  return <audio ref={player} className="program-sound" src={mediaUrl(cue.asset)} muted preload="auto"/>
}

/** Звук ролика программы с пульта, пока зал выключен. При включённом зале играет только его окно. */
export function ProgramSound({ state }: { state: State }) {
  const cue = state.program.media
  if (cue?.asset.kind !== 'video' || hallLive(state)) return null
  return <CueSound key={mediaUrl(cue.asset)} cue={cue}/>
}
