import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { Languages, Source, TranslationStatus } from '../transport/translation'
import type { useAudioChoice } from '../scripture/useAudioChoice'

export const languageNames: Record<string,string> = { kk:uiText("Казахский"), en:uiText("Английский"), ru:uiText("Русский"), pt:uiText("Португальский") }
const names = languageNames

type SettingsProps = {
  status: TranslationStatus
  choice: ReturnType<typeof useAudioChoice>
  values: Languages
  change: (next: Languages) => void
  probe: () => void
  enabled: boolean
}

export function SessionSettings({status,choice,values,change,probe,enabled}: SettingsProps) {
  const busy = !!status.run_id
  const locked = busy || status.probing || status.named !== null
  const receiver = status.named == null ? choice.input : status.named ? 'efir' : 'python'
  const level = status.level
  return <div className="translation-detail">
    <p>{uiText("Общий вход для перевода и «Стиха по речи»")}</p>
    <label>{uiText("Вход Dante")}
      <select value={receiver} disabled={locked} onChange={e => choice.selectInput(e.target.value)}>
        <option value="auto">{uiText("Авто · Python")}</option>
        <option value="python">Python</option>
        <option value="efir">Efir.Audio</option>
        {receiver === 'browser' && <option value="browser" disabled>{uiText("Выберите Dante")}</option>}
      </select>
    </label>
    <label>{uiText("Канал")}
      <select disabled={locked} value={status.channel ?? choice.channel} onChange={e => choice.selectChannel(e.target.value)}>
        <option value="0">{uiText("Левый")}</option><option value="1">{uiText("Правый")}</option>
      </select>
    </label>
    <div className="translation-meter">
      <meter aria-label={uiText("Вход Dante")} min="-90" max="0" value={level ?? -90}/>
      {level != null ? <span>{level}{uiText(" дБFS")}</span> :
        <button disabled={!enabled || status.probing || receiver === 'browser'} onClick={probe}>
          {status.probing ? uiText("Подключение…") : uiText("Проверить вход")}</button>}
    </div>
    {status.input_error && level == null && <p role="alert">{status.input_error}</p>}
    <LanguageFields status={status} values={values} change={change}/>
  </div>
}

export function LanguageFields({status, values, change}: Pick<SettingsProps,'status' | 'values' | 'change'>) {
  const busy = !!status.run_id
  return <>
    <label>{uiText("Спикер")}
      <select value={values.source} disabled={busy}
        onChange={e => change({...values,source:e.target.value as Source})}>
        <option value="auto">{uiText("Авто")}</option><option value="ru">{uiText("Русский")}</option><option value="en">{uiText("Английский")}</option>
      </select>
    </label>
    <fieldset disabled={busy}><legend>{uiText("Для слушателей")}</legend>
      {Object.entries(names).map(([key,name]) => {
        const selected = values.langs.includes(key)
        return <label key={key}><input type="checkbox" checked={selected}
          disabled={selected && values.langs.length === 1} onChange={() => change({...values,
            langs:selected ? values.langs.filter(l => l !== key) : [...values.langs,key]})}/>
          {name}{values.source === key ? uiText(" · оригинал") : ''}</label>
      })}
    </fieldset>
    {status.project && <p>Vertex AI · {status.project} · {status.location}<br/>{status.model}</p>}
    {status.api && <p>Agape · {status.api}</p>}
    {status.issue && <p>{uiText("Настройка на ПК — app/Setup-Translation.ps1")}</p>}
  </>
}

export function SessionDetails({status}: {status: TranslationStatus}) {
  function channel(lang: string) {
    if (lang === status.direct) return uiText("Оригинал")
    if (status.receiving.includes(lang)) return uiText("Перевод")
    if (status.active.includes(lang)) return uiText("Ждём звук")
    if (status.pending.includes(lang)) return uiText("Подключение")
    return uiText("Ожидание")
  }
  const seconds = Math.max(0, Math.floor(Date.now()/1000) - (status.started ?? 0))
  return <div className="translation-detail">
    {status.langs.map(lang => <div key={lang} className="translation-language">
      <span>{names[lang]}</span><strong>{status.counts[lang] ?? 0}</strong><span>{channel(lang)}</span>
    </div>)}
    <p>{uiText("Потоков Vertex AI — ")}{status.active.length} · {Math.floor(seconds/60)}{uiText(" мин")}</p>
    {status.estimated_usd != null && <p>{uiText("Оценка расхода — ")}{status.estimated_usd.toFixed(2)} USD</p>}
  </div>
}

type ConsentProps = {
  status: TranslationStatus
  values: Languages
  input: { named: boolean; channel: number }
  close: () => void
  start: () => void
}

export function TranslationConsent({status,values,input,close,start}: ConsentProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [allow, confirm] = useState(false)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="translation-consent" ref={ref} aria-labelledby="start-translation" onCancel={close}
    onKeyDown={e => e.stopPropagation()}>
    <header><h2 id="start-translation">{uiText("Запустить перевод?")}</h2>
      <button aria-label={uiText("Закрыть")} onClick={close}><X size={20}/></button></header>
    <p><strong>Dante · {input.named ? 'Efir.Audio' : 'Python'} · {input.channel ? uiText("правый") : uiText("левый")}{uiText(" канал")}</strong></p>
    <p>{uiText("По запросу слушателей речь передаётся в Google Vertex AI. Оплата за каждый язык перевода.")}</p>
    <p>{uiText("Голос и субтитры доступны всем по ссылке через LiveKit. Agape хранит статистику.")}</p>
    <p>{status.url}</p>
    <p>{uiText("Языки · ")}{values.langs.map(lang => names[lang]).join(', ')}</p>
    {values.langs.includes(values.source) && <p>{names[values.source]}{uiText(" · слушатели получат оригинал с микрофона без перевода и субтитров.")}</p>}
    {status.insecure && <label><input type="checkbox" checked={allow} onChange={e => confirm(e.target.checked)}/>
      {uiText("Разрешаю HTTP и WS для этого запуска. Адреса подключения и токены могут передаваться без шифрования.")}</label>}
    <footer><button onClick={close}>{uiText("Отмена")}</button>
      <button disabled={status.insecure && !allow} onClick={start}>{uiText("Разрешить и запустить")}</button></footer>
  </dialog>
}
