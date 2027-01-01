import { uiText } from '../i18n.ts'
import { AudioLines, ChevronDown, Mic, Settings2, Square } from 'lucide-react'
import { useState } from 'react'
import type { VoiceMode } from '../scripture/useVoice'
import { VoiceInputFields } from '../scripture/VoiceInputSettings'
import type { SongGuide } from './useSongGuide'
import { summaries } from './serviceStatus'
import { AutoSwitch } from './AutoSwitch'
import type { SongFollow } from './useSongFollow'
import '../styles/song-guide.css'

export function SongControls({ guide, follow, locked }: { guide: SongGuide; follow: SongFollow; locked: boolean }) {
  const { voice, mode } = guide
  const [settings, configure] = useState(false)
  const idle = voice.phase === 'idle'
  const listening = voice.phase === 'listening'
  const label = mode === 'scripture' && listening ? uiText("Писание") : summaries[guide.status]
  const error = voice.error || (guide.failed ? uiText("Поиск по библиотеке недоступен. Проверяем открытую страницу.") : '')
  return <div className="song-controls">
    <div className="song-transport">
      <label title={uiText("Общий вход для песен и Писания")}>
        <select value={mode} onChange={e => guide.setMode(e.target.value as VoiceMode)} aria-label={uiText("Режим распознавания")}>
          <option value="auto">{uiText("Авто")}</option><option value="songs">{uiText("Песни")}</option><option value="scripture">{uiText("Писание")}</option>
        </select><ChevronDown size={13}/>
      </label>
      <span className="song-signal" data-mode={guide.status} title={voice.source || voice.startup}>
        {listening ? <AudioLines size={16}/> : <Mic size={15}/>} {label}
      </span>
      <button type="button" className="song-power" disabled={voice.phase === 'stopping'}
        title={idle ? uiText("Включить общий вход песен и Писания") : uiText("Остановить общий вход до следующего запуска")}
        onClick={() => idle ? void voice.start() : voice.stop()}>
        {!idle && <Square size={9} fill="currentColor"/>}{idle ? uiText("Включить") : voice.phase === 'starting' ? uiText("Отмена") : uiText("Стоп")}
      </button>
      <button type="button" aria-label={uiText("Настройки распознавания песен")} title={uiText("Вход, автозапуск и подсказки")}
        aria-expanded={settings} onClick={() => configure(!settings)}><Settings2 size={16}/></button>
    </div>
    <AutoSwitch label={uiText("Песня идёт за голосом")} checked={follow.on} onChange={follow.set}
      title={uiText("Показывает соседний слайд, когда его слова точно распознаны. Ваш выбор слайда ставит режим на паузу.")}/>
    {listening && <div className="song-level" role="meter" aria-label={uiText("Уровень входа")} aria-valuemin={-70}
      aria-valuemax={0} aria-valuenow={Math.max(-70, Math.min(0, voice.level ?? -70))}>
      <i style={{ width: Math.max(0, Math.min(100, ((voice.level ?? -70) + 70) * 100 / 70)) + '%' }}/>
    </div>}
    {error && <p role="alert">{error}</p>}
    {settings && <div className="song-options">
      {voice.source && !idle && <span className="song-source" title={voice.source}>{voice.source}</span>}
      <VoiceInputFields voice={voice} locked={locked} compact/>
      <label><input type="checkbox" checked={guide.mark} onChange={e => guide.setMark(e.target.checked)}/>{uiText("Метка на слайде")}</label>
      <label><input type="checkbox" checked={guide.transcript}
        onChange={e => guide.setTranscript(e.target.checked)}/>{uiText("Распознанные слова")}</label>
    </div>}
    {!settings && listening && guide.transcript && guide.heard && <div className="song-heard" title={guide.heard}>
      {guide.heard.split(/\s+/).slice(-10).join(' ')}
    </div>}
  </div>
}
