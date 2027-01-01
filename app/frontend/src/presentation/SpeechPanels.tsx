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
import { TranslationDock } from '../translation/TranslationDock'
import { useTranslationFeed } from '../translation/useTranslation'

type Props = {
  songs: SongDesk
  onStatus: (status: ServiceStatus) => void
  preferences?: SettingsHost
  // Состояние автоматического показа выводится рядом с кнопкой «Дальше».
  onAutomatic: (value: { song: SongFollow; verse: NamedVerse }) => void
  showNamed: (verse: Verse) => Promise<boolean>
  scripture: Omit<ComponentProps<typeof VoiceDock>, 'voice' | 'inputLocked' | 'named'>
  translation: Omit<ComponentProps<typeof TranslationDock>, 'feed'>
}

export function SpeechPanels({ songs, onStatus, onAutomatic, showNamed, preferences, scripture, translation }: Props) {
  const feed = useTranslationFeed()
  const status = feed.snapshot
  const current = scripture.current
  const [mode, change] = useState(initialMode)
  const voice = useVoice(current?.kind === 'scripture' ? current : null, 'program', feed.connected ? status : null, mode)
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
  const inputLocked = !!status?.run_id || !!status?.probing || status?.named != null
  const microphone = mode === 'songs' ? 'idle' : voice.error ? 'error' : voice.phase
  const session = !feed.connected || !status ? 'offline'
    : status.warning && status.phase === 'running' ? 'warning' : status.phase
  useEffect(() => {
    onStatus({ songs:guide.status, voice: microphone, translation: session })
  }, [microphone, session, onStatus, guide.status])
  return <>
    {songs.visible && <SongSearch {...songs} guide={guide} follow={follow} inputLocked={inputLocked}/>}
    {scripture.visible && mode === 'songs' && <div className="song-route-note">{uiText("Выбран режим «Песни»")}
      <button type="button" onClick={() => guide.setMode('auto')}>{uiText("Включить «Авто»")}</button>
    </div>}
    <TranslationDock {...translation} feed={feed}/>
    <VoiceDock {...scripture} named={named} voice={voice} inputLocked={inputLocked}/>
    {preferences && <PanelBoundary close={preferences.close}><SettingsDialog host={preferences} voice={voice} feed={feed}/></PanelBoundary>}
  </>
}
