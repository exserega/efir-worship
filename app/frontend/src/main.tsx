import { language } from './i18n.ts'
import { stageHost } from './presentation/StageMonitors'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { keepDeskSettings, restoreDeskSettings } from './transport/deskSettings'
import { cleanPaste } from './presentation/editor/cleanText'
import './styles.css'

document.addEventListener('paste', cleanPaste)

async function start() {
  const desk = location.pathname === '/'
  // Настройки читаются при загрузке модулей, поэтому возвращённые вступают в силу после обновления страницы.
  if (desk && await restoreDeskSettings()) { location.reload(); return }
  if (desk) stageHost?.postMessage('ui-language:' + language)
  document.documentElement.lang = language
  if (language === 'en') document.title = 'Efir — Worship desk'
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
  if (desk) keepDeskSettings()
}

void start()
