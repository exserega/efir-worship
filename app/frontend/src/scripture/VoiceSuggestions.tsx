import { serverText, uiText } from '../i18n.ts'
import { VoiceInputSettings } from './VoiceInputSettings'
import { Mic, Square } from 'lucide-react'
import type { ScriptureText, Verse } from '../protocol'
import { useVoice } from './useVoice'
import { evidenceLabel } from './evidence'

export function VoiceSuggestions({ current, destination, onSelect }: {
  current?: ScriptureText | null
  destination: string
  onSelect: (verse: Verse) => void
}) {
  const voice = useVoice(current, destination)
  const { phase, matches, error, start, stop, translations, translation, selectTranslation } = voice

  return <section className="voice-suggestions" aria-label={uiText("Голосовые подсказки")}>
    <div className="voice-controls">
      <h3>{uiText("Голосовые подсказки")}</h3>
      {phase === 'idle'
        ? <button type="button" className="button" onClick={() => void start()}><Mic size={15} />{uiText(" Включить микрофон")}</button>
        : <button type="button" className="button" disabled={phase === 'stopping'} onClick={stop}>
          <Square size={14} />{uiText(" Остановить микрофон")}
        </button>}
    </div>
    <VoiceInputSettings voice={voice}/>
    {voice.transcript.length > 0 && <p className="muted">{uiText("Распознано · ")}{voice.transcript.at(-1)}</p>}
    {phase !== 'idle' && <p role="status" className="muted">
      {phase === 'starting' ? voice.startup + '…'
        : phase === 'stopping' ? uiText("Завершаем распознавание…") : uiText("Микрофон включён. Назовите книгу, главу и стих, затем сделайте паузу.")}
    </p>}
    {error && <p role="alert" className="feedback">{error}</p>}
    {!error && voice.notice && <p role="status" className="muted">{serverText(voice.notice)}</p>}
    {translations.length > 1 && <label className="voice-controls">{uiText("Перевод для подсказок")}
      <select value={translation} onChange={(event) => selectTranslation(event.target.value)}>
        <option value="">{uiText("Все переводы")}</option>
        {translations.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>}
    <div className="voice-matches" aria-live="polite">
      {matches.map(match => <div className="voice-match" key={match.reference}>
        <strong>{match.reference}</strong>
        {!match.quote_stats && <small className="muted">{evidenceLabel(match)}</small>}
        {match.verses.length ? match.verses.map(verse => <button key={verse.translation} type="button" className="button"
          onClick={() => onSelect(verse)}>
          {uiText("В предпросмотр · ")}{verse.translation}
          {match.quote_stats && <small>{evidenceLabel(match, verse.translation)}</small>}
        </button>)
          : <p className="muted">{uiText("Ссылка распознана. Проверьте адрес, перевод или длину отрывка.")}</p>}
      </div>)}
    </div>
  </section>
}
