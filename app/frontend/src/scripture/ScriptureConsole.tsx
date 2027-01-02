import { uiText } from '../i18n.ts'
import { VerseNavigator, verseMaterial } from './VerseNavigator'
import { ArrowRight, Cable, Copy, ExternalLink, Layers3 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Bible } from '../bible/Bible'
import { ConsoleHeader } from '../ConsoleHeader'
import { api, json, sendCommand } from '../transport/http'
import { useFeed } from '../transport/useFeed'
import type { ScriptureText, State } from '../protocol'
import { VoiceSuggestions } from './VoiceSuggestions'
import { VerseDesigner } from './templates/VerseDesigner'
import { VerseCanvas } from '../display/VerseCanvas'
import { SlideContent } from '../display/SlideContent'
import { displayVerse } from '../display/verseLayout'

type Destination = 'efir' | 'propresenter' | 'obs'
type ProPresenterStatus = {
  version: string
  template: 'missing' | 'invalid' | 'ready'
  active: boolean
  port: number
}

const source = '/display/scripture'
const emptyVerse = { reference: '', text: '' }

export function ScriptureConsole() {
  const { snapshot: state, connected, accept } = useFeed<State>('/ws')
  const [destination, setDestination] = useState<Destination>('efir')
  const [port, setPort] = useState(() => localStorage.getItem('efir-propresenter-port') ?? '50001')
  const [status, setStatus] = useState<ProPresenterStatus | null>(null)
  const [verse, setVerse] = useState<ScriptureText>(emptyVerse)
  const [external, setExternal] = useState<ScriptureText | null>(null)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null)
  const inFlight = useRef(false)
  const checked = status?.port === Number(port) ? status : null
  const overlay = state?.program.overlay
  const current = destination === 'efir' ? (overlay?.kind === 'scripture' ? overlay : null)
    : destination === 'obs' ? state?.scripture : checked?.active ? external : null
  const validPort = /^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535
  const ready = destination === 'propresenter' ? checked?.template === 'ready' : connected && state !== null
  const surface = destination === 'obs' ? 'obs' : 'audience'
  const layout = destination === 'propresenter' ? undefined : state?.verse_templates?.[surface]

  async function run(operation: () => Promise<void>) {
    if (inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setNotice(null)
    try {
      await operation()
    } catch (error) {
      setNotice({ text: (error as Error).message, error: true })
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }

  function check() {
    if (!validPort) return
    void run(async () => {
      setChecking(true)
      try {
        const current = await api<Omit<ProPresenterStatus, 'port'>>('/api/propresenter?port=' + Number(port))
        if (!current.active || !checked) setExternal(null)
        setStatus({ ...current, port: Number(port) })
        localStorage.setItem('efir-propresenter-port', port)
      } catch (error) {
        setStatus(null)
        throw error
      } finally {
        setChecking(false)
      }
    })
  }

  function toggle(show: boolean, selected = verse) {
    const content = { ...selected, text: selected.text.trim(), reference: selected.reference.trim() }
    void run(async () => {
      if (destination === 'efir' && state && connected) {
        accept(await sendCommand(state, show ? { action:'overlay',targets:'program',material:verseMaterial(content) }
          : { action:'dismiss',targets:'program' }))
        if (show) setVerse(content)
        setNotice({text:show ? (state.armed ? uiText("Стих показан на включённых выходах «Эфира».") : uiText("Стих в предпросмотре. Включите нужный экран в пульте.")) : uiText("Стих снят."),error:false})
        return
      }
      if (destination === 'obs') {
        if (!state || !connected) return
        accept(await sendCommand(state, { action: 'scripture', verse: show ? content : null }))
        if (show) setVerse(content)
        setNotice({ text: show ? uiText("Стих отправлен на отдельный выход OBS.") : uiText("Выход Писания очищен."), error: false })
        return
      }
      if (destination !== 'propresenter' || !checked || (show && checked.template !== 'ready')) return
      const target = { port: checked.port }
      await api('/api/propresenter/' + (show ? 'show' : 'hide'), json(show ? {
        ...target, verse: { reference: content.reference, text: content.text },
      } : target))
      setStatus({ ...checked, active: show })
      setExternal(show ? content : null)
      if (show) setVerse(content)
      setNotice({
        text: show ? uiText("ProPresenter принял команду показа. Проверьте выход.") : uiText("ProPresenter принял команду скрытия."),
        error: false,
      })
    })
  }

  async function copySource() {
    const url = new URL(source, location.href).href
    try {
      await navigator.clipboard.writeText(url)
      setNotice({ text: uiText("Адрес Browser Source скопирован."), error: false })
    } catch {
      setNotice({ text: url, error: false })
    }
  }

  return <div className="console">
    <ConsoleHeader connected={connected} scripture/>
    <div className="desk deck-desk companion-desk">
      <aside className="rail">
        <div className="rail-heading"><h2>{uiText("Библия")}</h2></div>
        <Bible focus canImport={connected && !state?.armed} onSelect={setVerse} />
      </aside>
      <main className="deck-panel scripture-work">
        <div className="workspace-heading"><h2>{uiText("Только Писание")}</h2>
          {state && destination !== 'propresenter' && <VerseDesigner media={state.program.media} templates={state.verse_templates} initial={surface}
            enabled={connected && !busy} verse={verse} error={notice?.error ? notice.text : undefined}
            save={async templates => {
              let saved = false
              await run(async () => {
                accept(await sendCommand(state, {action:'save_verse_templates', templates}))
                saved = true
              })
              return saved
            }}/>}
          <a className="button" href="/scripture/assistant" target="_blank" rel="noreferrer"><ExternalLink size={15} />{uiText(" Помощник")}</a>
        </div>
        <p className="muted">{uiText("Подготовьте стих для показа поверх текущей презентации.")}</p>
        <VerseNavigator key={destination + port} current={current} enabled={ready && !busy}
          onShow={next => toggle(true, next)}/>
        <VoiceSuggestions current={current} destination={destination + port} onSelect={setVerse} />
        <form className="scripture-form" onSubmit={(event) => { event.preventDefault(); if (ready) toggle(true) }}>
          <label>{uiText("Ссылка")}<input required maxLength={120} value={verse.reference} placeholder={uiText("Бытие 1:1")}
            onChange={(event) => setVerse({ ...verse, translation: undefined, reference: event.target.value })} /></label>
          <label>{uiText("Текст стиха")}<textarea required maxLength={1600} rows={4} placeholder={uiText("Выберите стих в Библии или вставьте текст")}
            value={verse.text} onChange={(event) => setVerse({ ...verse, translation: undefined, text: event.target.value })} /></label>
          <div className="verse-preview" data-audience={destination === 'efir'} aria-label={uiText("Предпросмотр стиха")}>
            {layout && verse.text.trim() ? <VerseCanvas surface={surface} layout={layout} verse={verse}/>
              : destination === 'efir' && verse.text.trim() ? <SlideContent material={verseMaterial(verse)}/>
              : verse.text.trim() ? <div className="lower-third" data-dense={verse.text.length > 180}>
              <p>{displayVerse(verse).text}</p>{verse.reference && <span>{verse.reference}</span>}
            </div> : <span className="muted">{uiText("Предпросмотр стиха")}</span>}
          </div>
          <div className="companion-actions">
            <button className="button primary" type="submit" disabled={!ready || busy || !verse.reference.trim() || !verse.text.trim()}>
              <ArrowRight size={17} />{uiText(" Показать стих")}
            </button>
            <button className="button" type="button" onClick={() => toggle(false)} disabled={busy || (
              destination === 'efir' ? !state?.program.overlay || !connected : destination === 'obs' ? !state?.scripture || !connected : !checked || checked.template === 'missing'
            )}><Layers3 size={16} />{uiText(" Скрыть стих")}</button>
          </div>
          {notice && <p className="feedback" role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
        </form>
      </main>
      <aside className="output-dock companion-settings">
        <h3>{uiText("Куда показывать")}</h3>
        <div className="companion-destinations">
          <button className="button" disabled={busy} type="button" aria-pressed={destination === 'efir'} onClick={() => setDestination('efir')}>{uiText("Эфир")}</button>
          <button className="button" disabled={busy} type="button" aria-pressed={destination === 'propresenter'} onClick={() => {
            setDestination('propresenter')
          }}>ProPresenter</button>
          <button className="button" disabled={busy} type="button" aria-pressed={destination === 'obs'} onClick={() => {
            setDestination('obs')
          }}>OBS</button>
        </div>
        {destination === 'efir' ? <p>{uiText("Стих появится поверх песни на включённых экранах. После снятия вернётся текущий слайд.")}</p> : destination === 'propresenter' ? <>
          <div className="propresenter-config">
            <label>{uiText("Порт API")}<input type="text" inputMode="numeric" maxLength={5} value={port} disabled={busy || Boolean(status?.active)}
              onChange={(event) => setPort(event.target.value)} /></label>
            <button className="button" type="button" onClick={check} disabled={busy || !validPort}>
              <Cable size={16} /> {checking ? uiText("Проверяю…") : uiText("Проверить связь")}
            </button>
          </div>
          {checked && <p className="bridge-report" role="status">
            <strong>{checked.version}</strong>
            <span>{checked.template === 'ready'
              ? checked.active ? uiText("Слой Писания активен") : uiText("Слой Писания готов")
              : checked.template === 'missing' ? uiText("Связь есть. Создайте сообщение «Эфир — Писание».")
                : uiText("Связь есть. В сообщении нужны два текстовых токена: Scripture и Reference.")}</span>
          </p>}
          <details className="bridge-help" open={!checked || checked.template !== 'ready'}>
            <summary>{uiText("Настройка ProPresenter")}</summary>
            <ol>
              <li>{uiText("В настройках сети ProPresenter включите сервер и укажите его порт здесь.")}</li>
              <li>{uiText("В разделе «Сообщения» создайте «Эфир — Писание». Добавьте текстовые токены Scripture и Reference. Порядок определяет, где окажется ссылка.")}</li>
              <li>{uiText("Выберите тему сообщения, включите слой Messages для нужных экранов и нажмите «Проверить связь».")}</li>
            </ol>
          </details>
        </> : <>
          <p className="muted">{uiText("Добавьте этот адрес в OBS как Browser Source поверх сцены. На этот выход поступают только стихи.")}</p>
          <div className="source-link">
            <a href={source} target="_blank" rel="noreferrer"><ExternalLink size={15} />{uiText(" Открыть выход")}</a>
            <button className="icon-button" type="button" aria-label={uiText("Копировать адрес Писания")} onClick={() => void copySource()}><Copy size={16} /></button>
          </div>
        </>}
      </aside>
    </div>
  </div>
}
