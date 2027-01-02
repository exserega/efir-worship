import { uiText, language, changeLanguage, serverText } from '../i18n.ts'
import { preferredEdition } from '../bible/edition'
import { preferredFirst } from '../bible/preferredFirst'
import { VerseNavigator } from './VerseNavigator'
import { Cable, Check, EyeOff, Mic, Settings2, Square } from 'lucide-react'
import { useState } from 'react'
import { VoiceInputSettings } from './VoiceInputSettings'
import { AssistantLookup } from './AssistantLookup'
import { usePresenter } from './usePresenter'
import { useVoice } from './useVoice'
import { evidenceLabel } from './evidence'

export function ScriptureAssistant() {
  const presenter = usePresenter()
  const voice = useVoice(presenter.current, presenter.destination + presenter.port)
  const [settings, showSettings] = useState(false)
  const ready = presenter.ready
  const preferred = preferredEdition(voice.translation, voice.translations.length ? voice.translations : undefined, voice.language)
  const bridgeLabel = presenter.destination === 'efir' ? uiText("Выход · Эфир") : ready ? uiText("ProPresenter готов") : presenter.busy ? uiText("Проверяем связь") : uiText("Настроить связь")

  return <main className="console scripture-assistant">
    <header className="assistant-header">
      <h1>{uiText("Помощник Писания")}</h1>
      <button type="button" className="button assistant-bridge" aria-expanded={settings} aria-controls="assistant-connection"
        data-ready={ready} onClick={() => showSettings(!settings)}><Settings2 size={15} /> {bridgeLabel}</button>
    </header>
    {settings && <section className="assistant-settings" id="assistant-connection" aria-label={uiText("Настройка вывода")}>
      <label>{uiText("Куда показывать ")}<select disabled={presenter.busy} value={presenter.destination}
        onChange={e => presenter.setDestination(e.target.value as 'efir'|'propresenter')}><option value="efir">{uiText("Эфир")}</option><option value="propresenter">ProPresenter</option></select></label>
      {presenter.destination === 'propresenter' && <>
      <label>{uiText("Порт ProPresenter")}<input type="text" inputMode="numeric" maxLength={5} value={presenter.port}
        disabled={presenter.busy || Boolean(presenter.configured?.active)} onChange={(event) => presenter.setPort(event.target.value)} /></label>
      <button type="button" className="button" disabled={presenter.busy || Boolean(presenter.port && !presenter.validPort)}
        onClick={() => void presenter.check()}><Cable size={15} />{uiText(" Проверить связь")}</button>
      {presenter.configured && <p className="muted">{presenter.configured.version}{ready ? uiText(" · Сообщение готово") : uiText(" · Проверьте сообщение «Эфир — Писание»")}</p>}
      </>}
    </section>}
    <VoiceInputSettings voice={voice}/>
    <div className="assistant-controls">
      {voice.phase === 'idle' ? <button className="button primary" type="button" onClick={() => void voice.start()}>
        <Mic size={16} />{uiText(" Включить микрофон")}
      </button> : <button className="button" type="button" disabled={voice.phase === 'stopping'} onClick={voice.stop}>
        <Square size={15} />{uiText(" Остановить микрофон")}
      </button>}
      <button className="button" type="button" disabled={presenter.busy || !presenter.showing}
        onClick={() => void presenter.send(null)}><EyeOff size={15} />{uiText(" Скрыть стих")}</button>
    </div>
    <VerseNavigator key={presenter.destination + presenter.port} current={presenter.current}
      enabled={ready && !presenter.busy} onShow={presenter.send}/>
    <section className="assistant-transcript" aria-label={uiText("Расшифровка")}>
      <div><h2>{uiText("Расшифровка")}</h2><span>{voice.silent ? uiText("Нет сигнала") : voice.phase === 'listening' ? uiText("Слушаю") : voice.phase === 'starting' ? voice.startup + '…'
        : voice.phase === 'stopping' ? uiText("Останавливаю…") : uiText("Микрофон выключен")}</span></div>
      {voice.transcript.length > 0 ? <ul>{[...voice.transcript].reverse().map((text, line) => <li key={line}>{text}</li>)}</ul>
        : <p className="muted">{voice.phase === 'listening' ? (voice.language === 'en' ? 'John chapter three verse sixteen' : uiText("Жду речь")) : uiText("После паузы здесь появится распознанный текст.")}</p>}
    </section>
    {voice.error && <p className="assistant-notice" role="alert">{voice.error}</p>}
    {presenter.notice && <p className="assistant-notice" role={presenter.notice.error ? 'alert' : 'status'}>
      {!presenter.notice.error && <Check size={15} />}{presenter.notice.text}</p>}
    {presenter.showing && !presenter.notice && <p className="assistant-notice">{uiText("Слой Писания активен")}</p>}
    <section className="assistant-suggestions" aria-label={uiText("Предложения Писания")}>
      <div><h2>{uiText("Предложения")}</h2>{voice.translations.length > 1 && <select aria-label={uiText("Перевод Библии")} value={voice.translation}
        onChange={(event) => voice.selectTranslation(event.currentTarget.value)}>
        <option value="">{uiText("Все переводы")}</option>{voice.translations.map((name) => <option key={name}>{name}</option>)}
      </select>}</div>
      {!voice.matches.length && <p className="muted" role="status">{voice.notice ? serverText(voice.notice) : uiText("Пока нет совпадений.")}</p>}
      {voice.matches.map(match => match.verses.length ? preferredFirst(match.verses, preferred).map(verse =>
        <button key={match.reference + verse.translation} className="assistant-choice" type="button"
          aria-label={`${uiText("Показать ")}${match.reference} · ${verse.translation}`} disabled={!ready || presenter.busy} onClick={() => void presenter.send(verse)}>
          <strong>{match.reference}</strong><span>{verse.text}</span><small>{evidenceLabel(match, verse.translation)} · {verse.translation}</small>
        </button>) : <p className="muted" key={match.reference}>{match.reference}{uiText(" · Текст отсутствует в выбранном переводе.")}</p>)}
    </section>
    <button type="button" className="button" onClick={() => changeLanguage(language === 'en' ? 'ru' : 'en')}>
      {language === 'en' ? uiText('Русский') : 'English'}
    </button>
    <AssistantLookup preferred={preferredEdition(voice.translation)} ready={ready && !presenter.busy} onShow={(verse) => void presenter.send(verse)} />
  </main>
}
