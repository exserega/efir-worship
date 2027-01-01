import type { useVoice } from './useVoice'

type Voice = ReturnType<typeof useVoice>
type FieldProps = { voice: Voice; disabled: boolean; labelledBy?: string }

export function VoiceInputSettings({voice}:{voice:Voice}) {
  return <div className="voice-input-settings">
    <details><summary>Звуковой вход</summary>
      <VoiceInputFields voice={voice}/>
    </details>
    {voice.phase === 'listening' && <p role="status">{voice.source}{voice.level !== null && ' · ' + voice.level + ' дБFS'}</p>}
  </div>
}

export const usesVia = (voice: Voice) => voice.input === 'efir' || voice.input === 'python'

export function LanguageSelect({voice, labelledBy}: Omit<FieldProps, 'disabled'>) {
  return <select aria-labelledby={labelledBy} disabled={voice.phase !== 'idle'} value={voice.language}
    title={voice.phase === 'idle' ? 'Один язык для всего звукового входа' : 'Сначала остановите микрофон'}
    onChange={e => voice.selectLanguage(e.target.value)}>
    <option value="ru">Русский · GigaAM</option>
    <option value="en">English · Zipformer</option>
  </select>
}

export function SourceSelect({voice, disabled, labelledBy}: FieldProps) {
  return <select aria-labelledby={labelledBy} disabled={disabled} value={usesVia(voice) ? 'dante' : voice.input}
    title={voice.input === 'browser' ? 'Микрофон Windows / DVS' : undefined}
    onChange={e => voice.selectInput(e.target.value === 'dante' ? voice.receiver : e.target.value)}>
    <option value="auto">Автовыбор</option>
    <option value="dante">Dante Via</option>
    <option value="browser">Микрофон Windows / DVS</option>
  </select>
}

export function ReceiverSelect({voice, disabled, labelledBy}: FieldProps) {
  return <select aria-labelledby={labelledBy} disabled={disabled} value={voice.input} onChange={e => voice.selectInput(e.target.value)}>
    <option value="python">Python</option>
    <option value="efir">Efir.Audio</option>
  </select>
}

export function ChannelSelect({voice, disabled, labelledBy}: FieldProps) {
  return <select aria-labelledby={labelledBy} disabled={disabled} value={voice.channel} onChange={e => voice.selectChannel(e.target.value)}>
    <option value="0">Левый (0)</option><option value="1">Правый (1)</option>
  </select>
}

export function VoiceInputFields({voice, locked = false, compact = false}:{
  voice:Voice; locked?: boolean; compact?: boolean
}) {
  const disabled = locked || voice.phase !== 'idle'
  const via = usesVia(voice)
  return <>
    <label>Язык речи<LanguageSelect voice={voice}/></label>
    <label>Источник<SourceSelect voice={voice} disabled={disabled}/></label>
    {via && <label>Приёмник в Via<ReceiverSelect voice={voice} disabled={disabled}/></label>}
    {voice.input !== 'browser' && <label>Канал Dante<ChannelSelect voice={voice} disabled={disabled}/></label>}
    {voice.autoStart !== undefined && <label className="voice-autostart" title="Общий звуковой вход для песен и Писания">
      <input type="checkbox" checked={voice.autoStart} onChange={e => voice.selectAutoStart(e.target.checked)}/>
      Слушать при запуске пульта
    </label>}
    {!compact && via && <p>Один приёмник и канал для песен, Писания и устного перевода.</p>}
  </>
}
