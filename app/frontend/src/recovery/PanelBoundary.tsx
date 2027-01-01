import { uiText } from '../i18n.ts'
import type { ReactNode } from 'react'
import { Boundary } from './Boundary'
import './recovery.css'

interface Props {
  resetKey?: string | number
  // Область сетки пульта, которую занимала панель.
  area?: string
  // Окно поверх пульта. Его можно закрыть, не открывая заново.
  close?: () => void
  children: ReactNode
}

export function PanelBoundary({ resetKey, area = '', close, children }: Props) {
  return <Boundary resetKey={resetKey} fallback={retry =>
    <section className={'panel-failure ' + area} data-over={!!close || undefined} role="alert">
      <p>{close ? uiText("Окно остановилось") : uiText("Панель остановилась")}{uiText(" из-за ошибки. Показ продолжается.")}</p>
      <div>
        <button type="button" className="button" onClick={retry}>{uiText("Открыть заново")}</button>
        {close && <button type="button" className="button" onClick={() => { close(); retry() }}>{uiText("Закрыть")}</button>}
      </div>
    </section>}>{children}</Boundary>
}

export function ConsoleBoundary({ children }: { children: ReactNode }) {
  return <Boundary fallback={() => <main className="console-failure" role="alert">
    <h1>{uiText("Пульт остановился из-за ошибки")}</h1>
    <p>{uiText("Показ в зале продолжается.")}</p>
    <button type="button" className="button primary" autoFocus onClick={() => location.reload()}>{uiText("Обновить пульт")}</button>
  </main>}>{children}</Boundary>
}
