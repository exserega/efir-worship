import { changeLanguage, language, uiText } from '../i18n.ts'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw, Search, WifiOff, X } from 'lucide-react'
import type { Command, State } from '../protocol'
import type { useVoice } from '../scripture/useVoice'
import type { Displays } from '../screens/outputs'
import { findSettings, pages, settings, type PageId, type SettingId } from './catalog'
import { AudioPage } from './AudioPage'
import { GeneralPage } from './GeneralPage'
import { NetworkPage } from './NetworkPage'
import { useDevices } from './devices'
import { TranslationSettings } from './TranslationSettings'
import { VideoPage } from './VideoPage'
import type { TranslationFeed } from '../translation/useTranslation'
import { screenCommand } from '../screens/outputs'
import { IconButton, PageHead } from './ui'
import './settings.css'
import './pages.css'

export type SettingsHost = {
  connected: boolean
  close: () => void
  screens: ReactNode
  state: State
  command: (cmd: Command) => Promise<boolean>
  displays?: Displays | null
  initial?: PageId
}

const pageName = (id: PageId) => pages.find(page => page.id === id)?.name ?? ''

export function SettingsDialog({ host, voice, feed }: {
  host: SettingsHost; voice: ReturnType<typeof useVoice>; feed: TranslationFeed
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const [tab, select] = useState<PageId>(host.initial ?? 'general')
  const [screensVisited, visit] = useState(host.initial === 'screens')
  const [target, setTarget] = useState<{ id: SettingId }>()
  const [query, search] = useState('')
  const devices = useDevices()
  const matches = findSettings(query).slice(0, 8)
  const audio = tab === 'audio'

  function navigate(id: PageId, setting?: SettingId) {
    search('')
    if (id === 'screens') visit(true)
    else if (tab === 'screens') screenCommand('stop-test')
    if (content.current) content.current.scrollTop = 0
    select(id)
    setTarget(setting ? { id: setting } : undefined)
  }

  function revealSetting(id: SettingId) {
    navigate(settings[id].page, id)
  }

  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  useLayoutEffect(() => {
    if (!target) return
    const page = dialog.current?.querySelector('.pref-page:not([hidden])')
    if (!page) return
    const row = page.querySelector(`[data-setting="${target.id}"]`)
    const anchor = row ?? page.querySelector('h2')
    if (!(anchor instanceof HTMLElement)) return
    const selector = 'button:enabled:not(.pref-hint > button), input:enabled:not([type=hidden]), select:enabled, textarea:enabled, a[href]'
    const controls = anchor.querySelector('.pref-control') ?? anchor
    const control = Array.from(controls.querySelectorAll<HTMLElement>(selector)).find(node => node.getClientRects().length)
    const focus = control ?? anchor
    const hadTabIndex = anchor.hasAttribute('tabindex')
    if (!control) anchor.tabIndex = -1
    anchor.setAttribute('data-found', '')
    anchor.scrollIntoView({ block: 'nearest' })
    focus.focus({ preventScroll: true })
    const timer = window.setTimeout(() => anchor.removeAttribute('data-found'), 1600)
    return () => {
      clearTimeout(timer)
      anchor.removeAttribute('data-found')
      if (!hadTabIndex) anchor.removeAttribute('tabindex')
    }
  }, [tab, target])

  return createPortal(<dialog ref={dialog} className="efir-settings pref-scope" aria-label={uiText("Настройки")}
    onCancel={event => {
      if (event.target !== event.currentTarget || event.defaultPrevented) return
      event.preventDefault()
      host.close()
    }} onKeyDown={event => event.stopPropagation()}>
    <header><h2>{uiText("Настройки")}</h2>
      <div className="pref-search">
        <Search size={14} aria-hidden="true"/>
        <input type="search" value={query} placeholder={uiText("Поиск настроек")} aria-label={uiText("Поиск настроек")}
          onChange={event => search(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing && matches[0]) {
              event.preventDefault()
              revealSetting(matches[0].id)
            }
          }}/>
      </div>
      <button type="button" aria-label={uiText("Закрыть настройки")} title={uiText("Закрыть · Esc")} onClick={host.close}><X size={17}/></button>
    </header>
    <div className="pref-body">
      <nav aria-label={query.trim() ? uiText("Результаты поиска") : uiText("Разделы настроек")}>
        {query.trim() ? (matches.length ? matches.map(({ id, page, label }) =>
          <button key={id} className="pref-result" onClick={() => revealSetting(id)}>
            <span>{label}<small>{pageName(page)}</small></span>
          </button>) : <p role="status">{uiText("Ничего не найдено")}</p>) :
          pages.map(({ id, name, icon: Icon }) =>
            <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => navigate(id)}>
              <Icon size={16} aria-hidden="true"/>{name}
            </button>)}
      </nav>
      <div className="pref-content" ref={content}>
        {!host.connected && <p className="pref-banner" role="alert">
          <WifiOff size={14} aria-hidden="true"/>{uiText("Нет связи с сервером. Доступны локальные настройки.")}
        </p>}
        {screensVisited && <div className="pref-page pref-wide" hidden={tab !== 'screens'}>{host.screens}</div>}
        <div className="pref-page" hidden={tab === 'screens'}>
          {tab !== 'screens' && <PageHead title={pageName(tab)}>
            {tab === 'general' && <label className="pref-language" data-setting="ui.language">
              {settings['ui.language'].label}
              <select value={language} onChange={e => changeLanguage(e.target.value === 'en' ? 'en' : 'ru')}>
                <option value="ru">Русский</option><option value="en">English</option>
              </select>
            </label>}
            {audio && <IconButton label={uiText("Обновить устройства")} onClick={() => void devices.refresh()}>
              <RefreshCw size={15} aria-hidden="true"/>
            </IconButton>}
          </PageHead>}
          {tab === 'general' && <GeneralPage state={host.state} connected={host.connected} command={host.command}
            displays={host.displays}/>}
          <AudioPage voice={voice} devices={devices} feed={feed} active={audio}/>
          {tab === 'video' && <VideoPage/>}
          {tab === 'network' && <NetworkPage state={host.state} connected={host.connected} command={host.command}/>}
          {tab === 'translation' && (feed.connected && feed.snapshot
            ? <TranslationSettings voice={voice} status={feed.snapshot} openInput={() => revealSetting('speech.source')}/>
            : <p className="pref-banner" role="status">{uiText("Нет связи с модулем перевода. Языки можно выбрать после подключения.")}</p>)}
        </div>
      </div>
    </div>
  </dialog>, document.body)
}
