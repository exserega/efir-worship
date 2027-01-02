import { uiText } from '../i18n.ts'
import { PanelBoundary } from '../recovery/PanelBoundary'
import { SongSearch } from './SongSearch'
import type { SongDesk } from './songDesk'
import { initialMode, useSongGuide } from './useSongGuide'
import { useEffect, useState } from 'react'
import type { ServiceStatus } from './serviceStatus'
import { useSongFollow, type SongFollow } from './useSongFollow'
import { useNamedVerse, type NamedVerse } from '../scripture/useNamedVerse'
import type { Verse } from '../protocol'
import type { ComponentProps } from 'react'
import { VoiceDock } from '../scripture/VoiceDock'
import { useVoice } from '../scripture/useVoice'
import { SettingsDialog, type SettingsHost } from '../settings/SettingsDialog'

type Props = {
  songs: SongDesk
  onStatus: (status: ServiceStatus) => void
  preferences?: SettingsHost
  // Состояние автоматического показа выводится рядом с кнопкой «Дальше».
  onAutomatic: (value: { song: SongFollow; verse: NamedVerse }) => void
  showNamed: (verse: Verse) => Promise<boolean>
  scripture: Omit<ComponentProps<typeof VoiceDock>, 'voice' | 'named'>
}

export function SpeechPanels({ songs, onStatus, onAutomatic, showNamed, preferences, scripture }: Props) {
  const current = scripture.current
  const [mode, change] = useState(initialMode)
  const voice = useVoice(current?.kind === 'scripture' ? current : null, 'program', mode)
  const guide = useSongGuide(songs, voice, mode, change)
  const follow = useSongFollow(songs, guide)
  const named = useNamedVerse(voice, mode, songs.state, songs.enabled, showNamed)
  useEffect(() => { onAutomatic({ song:follow, verse:named }) },
    [follow.status, follow.note, named.status, named.shown, onAutomatic])
  // Только при открытии пульта. Вкладки и смена настройки не возобновляют остановленный сеанс.
  useEffect(() => {
    if (!voice.autoStart) return
    let active = true
    queueMicrotask(() => { if (active) void voice.start() })
    return () => { active = false }
  }, [])
  const microphone = mode === 'songs' ? 'idle' : voice.error ? 'error' : voice.silent ? 'silent' : voice.phase
  useEffect(() => {
    onStatus({ songs:guide.status, voice: microphone })
  }, [microphone, onStatus, guide.status])
  return <>
    {songs.visible && <SongSearch {...songs} guide={guide} follow={follow}/>}
    {scripture.visible && mode === 'songs' && <div className="song-route-note">{uiText("Выбран режим «Песни»")}
      <button type="button" onClick={() => guide.setMode('auto')}>{uiText("Включить «Авто»")}</button>
    </div>}
    <VoiceDock {...scripture} named={named} voice={voice}/>
    {preferences && <PanelBoundary close={preferences.close}><SettingsDialog host={preferences} voice={voice}/></PanelBoundary>}
  </>
}
