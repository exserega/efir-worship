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
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
  if (desk) keepDeskSettings()
}

void start()
