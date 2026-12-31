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

  return <section className="voice-suggestions" aria-label="Голосовые подсказки">
    <div className="voice-controls">
      <h3>Голосовые подсказки</h3>
      {phase === 'idle'
        ? <button type="button" className="button" onClick={() => void start()}><Mic size={15} /> Включить микрофон</button>
        : <button type="button" className="button" disabled={phase === 'stopping'} onClick={stop}>
          <Square size={14} /> Остановить микрофон
        </button>}
    </div>
    <VoiceInputSettings voice={voice}/>
    {voice.transcript.length > 0 && <p className="muted">Распознано · {voice.transcript.at(-1)}</p>}
    {phase !== 'idle' && <p role="status" className="muted">
      {phase === 'starting' ? voice.startup + '…'
        : phase === 'stopping' ? 'Завершаем распознавание…' : 'Микрофон включён. Назовите книгу, главу и стих, затем сделайте паузу.'}
    </p>}
    {error && <p role="alert" className="feedback">{error}</p>}
    {!error && voice.notice && <p role="status" className="muted">{voice.notice}</p>}
    {translations.length > 1 && <label className="voice-controls">Перевод для подсказок
      <select value={translation} onChange={(event) => selectTranslation(event.target.value)}>
        <option value="">Все переводы</option>
        {translations.map((name) => <option key={name} value={name}>{name}</option>)}
      </select>
    </label>}
    <div className="voice-matches" aria-live="polite">
      {matches.map(match => <div className="voice-match" key={match.reference}>
        <strong>{match.reference}</strong>
        {!match.quote_stats && <small className="muted">{evidenceLabel(match)}</small>}
        {match.verses.length ? match.verses.map(verse => <button key={verse.translation} type="button" className="button"
          onClick={() => onSelect(verse)}>
          В предпросмотр · {verse.translation}
          {match.quote_stats && <small>{evidenceLabel(match, verse.translation)}</small>}
        </button>)
          : <p className="muted">Ссылка распознана. Проверьте адрес, перевод или длину отрывка.</p>}
      </div>)}
    </div>
  </section>
}
