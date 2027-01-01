import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { useEffect, useRef, useState } from 'react'
import { AlignLeft, AudioLines, BookOpen, Ellipsis, Images, Languages, Layers3, Monitor, Presentation,
  Send, Settings2, SlidersHorizontal, SquareStack, Timer, Workflow, X } from 'lucide-react'
import { timerStatus, timerText } from '../display/TimerReadout'
import type { ShowTimer } from '../protocol'
import type { DockPane } from './OutputDock'
import { indicator, summaries, type ServiceStatus } from './serviceStatus'
import { DockMenu } from './DockMenu'
import './dock-navigation.css'
import './side-dock.css'

const tools = [
  { id: 'audio', label: uiText("Аудио"), Icon: AudioLines },
  { id: 'timers', label: uiText("Таймеры"), Icon: Timer },
  { id: 'songs', label: uiText("Тексты"), Icon: AlignLeft },
  { id: 'voice', label: uiText("Писание"), Icon: BookOpen },
  { id: 'stage', label: uiText("Сцена"), Icon: Presentation },
  { id: 'messages', label: uiText("Сообщения"), Icon: Send },
  { id: 'props', label: uiText("Оверлеи"), Icon: Layers3 },
  { id: 'macros', label: uiText("Макросы"), Icon: Workflow },
  { id: 'translation', label: uiText("Устный перевод"), Icon: Languages },
  { id: 'show', label: uiText("Показ"), Icon: SlidersHorizontal },
  { id: 'layers', label: uiText("Слои"), Icon: SquareStack },
  { id: 'media', label: uiText("Фон и видео"), Icon: Images },
  { id: 'outputs', label: uiText("Выходы"), Icon: Monitor },
] as const

const layers = { stage_note: uiText("Подсказка сцене"), props: uiText("Оверлеи"), message: uiText("Сообщение") }
type Side = 'side' | 'classic'
type Layout = { tabs: DockPane[]; hidden: string[] }
const key = 'efir.dock.navigation.v1'
const viewKey = 'efir.dock.view'
const layoutKey = (view: Side) => view === 'classic' ? key : 'efir.dock.navigation.side'

function readLayout(view: Side, reset = false): Layout {
  let saved
  if (!reset) {
    try {
      saved = JSON.parse(localStorage.getItem(layoutKey(view)) ?? 'null')
      if (!saved && view === 'side') {
        const classic = readLayout('classic')
        return { ...classic, tabs: [...new Set<DockPane>([...classic.tabs, 'translation'])] }
      }
    } catch { /* Открыть с исходным набором вкладок. */ }
  }
  if (Array.isArray(saved?.tabs) && Array.isArray(saved.hidden)) {
    const tabs = tools.filter(t => saved.tabs.includes(t.id)).map(t => t.id)
    if (tabs.length) return { tabs, hidden: Object.keys(layers).filter(id => saved.hidden.includes(id)) }
  }
  const tabs: DockPane[] = ['audio', 'timers', 'songs', 'voice']
  if (view === 'side') tabs.push('translation')
  return { tabs, hidden: [] }
}

export function useDockLayout() {
  const [view, setView] = useState<Side>(() => {
    try { if (localStorage.getItem(viewKey) === 'classic') return 'classic' } catch { /* Локально. */ }
    return 'side'
  })
  const [layouts, setLayouts] = useState(() => ({ side: readLayout('side'), classic: readLayout('classic') }))

  useEffect(() => {
    try { localStorage.setItem(layoutKey(view), JSON.stringify(layouts[view])) } catch { /* Только в памяти. */ }
  }, [layouts, view])

  function switchView(next: Side) {
    setView(next)
    try { localStorage.setItem(viewKey, next) } catch { /* До закрытия окна. */ }
  }

  useEffect(() => {
    const host = (window as Window & { chrome?: { webview?: EventTarget } }).chrome?.webview
    function onMenu(event: Event) {
      if (document.querySelector('dialog[open]')) return
      const action = (event as MessageEvent<string>).data
      if (action === 'dock-side' || action === 'dock-classic') switchView(action === 'dock-side' ? 'side' : 'classic')
    }
    host?.addEventListener('message', onMenu)
    return () => host?.removeEventListener('message', onMenu)
  }, [])

  function save(next: Layout) {
    setLayouts(current => ({ ...current, [view]: next }))
  }
  return { view, switchView, layout: layouts[view], save }
}

type Preferences = ReturnType<typeof useDockLayout>

function ConfigureDock({ view, layout, save, close }: Omit<Preferences, 'switchView'> & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [draft, set] = useState(layout)
  useEffect(() => { dialog.current?.showModal() }, [])
  return <dialog className="dock-settings" ref={dialog} aria-label={uiText("Настроить панель")} onClose={close}>
    <header>{uiText("Настроить панель")}<button type="button" className="icon-button" aria-label={uiText("Закрыть")}
      onClick={() => dialog.current?.close()}><X size={17}/></button></header>
    <fieldset><legend>{uiText("Вкладки под монитором")}</legend>
      {tools.map(({ id, label }) => <label key={id}><input type="checkbox" checked={draft.tabs.includes(id)}
        disabled={draft.tabs.length === 1 && draft.tabs.includes(id)}
        onChange={e => set({ ...draft, tabs: e.target.checked ? [...draft.tabs, id] : draft.tabs.filter(t => t !== id) })}/>
        {label}</label>)}
    </fieldset>
    <fieldset><legend>{uiText("Кнопки снятия слоёв")}</legend>
      {Object.entries(layers).map(([id, label]) => <label key={id}><input type="checkbox" checked={!draft.hidden.includes(id)}
        onChange={e => set({ ...draft, hidden: e.target.checked ? draft.hidden.filter(v => v !== id) : [...draft.hidden, id] })}/>
        {label}</label>)}
    </fieldset>
    <p>{uiText("Внизу видны до двух выбранных кнопок по порядку списка. Активные слои всегда доступны для снятия.")}</p>
    <footer>
      <button className="button" type="button" onClick={() => set(readLayout(view, true))}>{uiText("По умолчанию")}</button>
      <button className="button" type="button" onClick={() => dialog.current?.close()}>{uiText("Отмена")}</button>
      <button className="button primary" type="button" onClick={() => {
        save(draft)
        dialog.current?.close()
      }}>{uiText("Сохранить")}</button>
    </footer>
  </dialog>
}

function Countdown({ timers }: { timers: ShowTimer[] }) {
  const [, refresh] = useState(0)
  const now = showNow()
  const next = timers.filter(timer => timerStatus(timer, now) === 'running')
    .sort((a, b) => a.ends_at_ms! - b.ends_at_ms!)[0]
  useEffect(() => {
    if (!next) return
    const id = setInterval(() => refresh(n => n + 1), 500)
    return () => clearInterval(id)
  }, [next?.id])
  return next ? <time title={next.name}>{timerText(next, now)}</time> : <span>{uiText("Таймеры")}</span>
}

type Props = Preferences & {
  pane: DockPane
  choose: (pane: DockPane) => void
  status: ServiceStatus
  timers: ShowTimer[]
  playing: boolean
}

export function DockNavigation({ view, switchView, layout, save, pane, choose, status, timers, playing }: Props) {
  const [settings, configure] = useState(false)
  const bar = useRef<HTMLDivElement>(null)
  const side = view === 'side'
  const pinned = tools.filter(t => layout.tabs.includes(t.id))
  const more = tools.filter(t => !layout.tabs.includes(t.id))
  const other = more.find(t => t.id === pane)

  function item({ id, label, Icon }: typeof tools[number]) {
    const phase = id === 'voice' ? status.voice : id === 'songs' ? status.songs :
      id === 'translation' ? status.translation : undefined
    const signal = phase === 'found' ? 'active' : phase ? indicator(phase) : id === 'audio' && playing ? 'active' : 'off'
    const description = phase ? summaries[phase] : id === 'audio' && playing ? uiText("Воспроизведение") : undefined
    const title = id === 'voice' ? uiText("Стих по речи и ручной поиск") : id === 'songs' ? uiText("Тексты песен · Поиск по словам и вокалу")
      : id === 'audio' ? uiText("Аудио · Дорожки и эффекты") : label
    const short: Partial<Record<DockPane, string>> = { translation: uiText("Перевод"), media: uiText("Фон"), messages: uiText("Сообщ.") }
    const caption = side && layout.tabs.includes(id) ? short[id] ?? label : label
    return <button key={id} type="button" title={description && phase && signal !== 'off' ? title + ' · ' + description : title}
      aria-label={label} aria-description={description}
      aria-pressed={pane === id} data-signal={signal} onClick={() => {
        choose(id)
        if (id === 'voice' || id === 'songs') requestAnimationFrame(() => {
          const selector = id === 'songs' ? '#output-songs input[aria-label="' + uiText("Слова песни") + '"]' : '#output-voice .search-form input'
          document.querySelector<HTMLInputElement>(selector)?.focus({ preventScroll: true })
        })
      }}>
      <Icon size={16}/>
      {id === 'timers' && layout.tabs.includes(id) ? <Countdown timers={timers}/> : <span>{caption}</span>}
    </button>
  }

  return <div className="dock-navigation" ref={bar}>
    <nav className="dock-tabs" aria-label={uiText("Настройки под монитором")}
      data-many={pinned.length > 4}
      onKeyDown={event => {
        if (!side || !['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
        const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > button')]
        const index = buttons.indexOf(event.target as HTMLButtonElement)
        if (index < 0) return
        event.preventDefault()
        event.stopPropagation()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        buttons[event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 :
          (index + delta + buttons.length) % buttons.length].focus()
      }}
      onContextMenu={event => {
        event.preventDefault()
        configure(true)
      }}>
      {pinned.map(item)}
      <DockMenu label={uiText("Ещё инструменты")} title={other?.label ?? uiText("Ещё инструменты")} active={!!other}
        trigger={<><Ellipsis size={18}/>{side && <span>{uiText("Ещё")}</span>}</>}>
        {more.map(item)}
        {more.length > 0 && <hr/>}
        <button type="button" onClick={() => switchView(side ? 'classic' : 'side')}>
          <SlidersHorizontal size={16}/>{side ? uiText("Вид · вкладки сверху") : uiText("Вид · вкладки слева")}
        </button>
        <button type="button" onClick={() => configure(true)}><Settings2 size={16}/>{uiText("Настроить панель")}</button>
      </DockMenu>
    </nav>
    {settings && <ConfigureDock view={view} layout={layout} save={save} close={() => {
      configure(false)
      bar.current?.querySelector<HTMLButtonElement>('.dock-menu-trigger')?.focus()
    }}/>}
  </div>
}
