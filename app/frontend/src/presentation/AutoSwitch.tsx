import { uiText } from '../i18n.ts'
import { AudioLines, BookOpen, Pause, Play } from 'lucide-react'
import type { NamedVerse } from '../scripture/useNamedVerse'
import type { SongFollow } from './useSongFollow'
import './auto-show.css'

export function AutoSwitch({ label, title, checked, onChange }: {
  label: string; title: string; checked: boolean; onChange: (value: boolean) => void
}) {
  return <label className="auto-switch" title={title}>
    <span>{label}</span>
    <input type="checkbox" role="switch" className="pref-switch" checked={checked}
      onChange={event => onChange(event.target.checked)}/>
  </label>
}

// Включённый автоматический показ всегда виден у кадра, даже если панель режима закрыта.
export function AutoStatus({ song, verse }: { song: SongFollow; verse: NamedVerse }) {
  if (!song.on && !verse.on) return null
  return <div className="auto-status">
    {song.on && <div data-state={song.status} role="status"><AudioLines size={14}/>
      <span><b>{uiText("Песня")}</b> {song.note}</span>
      {song.status === 'following' && <button type="button" title={uiText("Вести песню самому")} onClick={song.stop}>
        <Pause size={12}/>{uiText("Пауза")}</button>}
      {song.status === 'paused' && <button type="button" title={uiText("Дальше песню ведёт голос")} onClick={song.resume}>
        <Play size={12}/>{uiText("По голосу")}</button>}
    </div>}
    {verse.on && <div data-state={verse.status === 'silent' ? 'silent' : 'following'} role="status"><BookOpen size={14}/>
      <span>{verse.shown ? <><b>{uiText("По голосу")}</b> {verse.shown}</>
        : <><b>{uiText("Стих")}</b> {verse.status === 'silent' ? uiText("микрофон выключен") : uiText("жду названное место")}</>}</span>
    </div>}
  </div>
}
