import { uiText } from '../i18n.ts'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useAudioQueue } from '../media/useAudioQueue'
import { ProgramSound } from '../media/ProgramSound'
import type { MediaAsset, MusicState } from '../media/types'
import type { Command, State } from '../protocol'
import type { PlanExtra } from './libraryProtocol'

type Props = {
  state: State
  enabled: boolean
  program: () => void
  command: (payload: Command) => Promise<boolean>
}

export function mediaEntry(file: MediaAsset, background = false): PlanExtra {
  return { kind: background ? 'background' : file.kind, title: file.name.slice(0,500), asset_id: file.id }
}

export function dragMedia(data: DataTransfer, file: MediaAsset) {
  data.setData('application/x-efir-plan-media', JSON.stringify(mediaEntry(file)))
}

function usePlayers({state, enabled, program, command}: Props) {
  const queue = useAudioQueue()
  const [transport, setTransport] = useState<'audio'|'video'>('video')
  const [musicState, setMusicState] = useState<MusicState>('stopped')
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null)
  const plan = state.library?.plan_id
  const cue = state.program.media

  async function add(file: MediaAsset, background = false) {
    if (!enabled || !plan) return
    const extra = mediaEntry(file, background)
    if (await command({action:'library', operation:{kind:'add_extra', plan_id:plan, extra}})) {
      requestAnimationFrame(() => {
        const rows = document.querySelector('.plan-rows')
        if (rows) rows.scrollTop = rows.scrollHeight
      })
    }
  }

  function start(item: string, file: MediaAsset, background = false) {
    if (!enabled) return
    if (file.kind === 'audio') {
      queue.play('service', [{key:item, file, name:file.name}])
      if (!file.options?.sound_effect) setTransport('audio')
      return
    }
    program()
    setTransport('video')
    void command({action:'background', targets:'program', asset_id:file.id,
      fit:file.options?.fit ?? (background ? 'cover' : 'contain'), clip:!background})
  }

  function control(file: MediaAsset, op: 'pause'|'resume'|'stop'|'restart') {
    if (file.kind === 'audio') {
      if (op === 'stop' && queue.pending?.asset.id === file.id) queue.cancelPending()
      if (file.options?.sound_effect) { if (op === 'stop') queue.stopEffect(file.id); return }
      if (!audio || file.id !== queue.track?.asset.id) return
      if (op === 'stop' || op === 'pause') {
        audio.pause()
        if (musicState === 'starting') setMusicState('stopped')
        if (op === 'stop') { audio.currentTime = queue.track.asset.options?.start ?? 0; setMusicState('stopped') }
      } else {
        if (op === 'restart') audio.currentTime = queue.track.asset.options?.start ?? 0
        setMusicState('starting')
      }
      return
    }
    if (!enabled || cue?.asset.id !== file.id) return
    if (file.kind === 'image') void command({action:'background', targets:'program', asset_id:null})
    else void command({action:'media_transport', targets:'program', asset_id:file.id, operation:op})
  }

  return {queue, transport, setTransport, musicState, setMusicState, audio, setAudio,
    add, start, control, enabled, cue, plan}
}

const Context = createContext<ReturnType<typeof usePlayers> | null>(null)
export function PlanPlayback({children, ...props}: Props & {children: ReactNode}) {
  const players = usePlayers(props)
  return <Context.Provider value={players}>{children}<ProgramSound state={props.state}/></Context.Provider>
}

export function usePlanPlayback() {
  const players = useContext(Context)
  if (!players) throw new Error(uiText("Нет плеера плана"))
  return players
}
