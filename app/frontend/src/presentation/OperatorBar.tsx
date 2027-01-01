import { uiText } from '../i18n.ts'
import { indicator, summaries, type ServiceStatus } from './serviceStatus'
import { ToolbarIcon } from './ToolbarIcon'
import { DeskMenu } from './DeskMenu'
import type { DockPane } from './OutputDock'

interface Props {
  status: ServiceStatus
  canSearch: boolean
  canEdit: boolean
  bibleOpen: boolean
  mediaOpen: boolean
  onSearch: () => void
  onText: () => void
  canFormat: boolean
  onThemes: () => void
  onEdit: () => void
  onBible: () => void
  onMedia: () => void
  pane: DockPane
  onPane: (pane: 'voice' | 'translation' | 'songs') => void
  onOutputs: () => void
}

export function OperatorBar({ status, canSearch, canEdit, bibleOpen, mediaOpen,
  onSearch, onText, canFormat, onEdit, onThemes, onBible, onMedia, onOutputs, pane, onPane }: Props) {
  const songState = status.songs ?? 'idle'
  return <nav className="operator-bar" aria-label={uiText("Быстрые команды")}>
    <div className="operator-actions">
      <button type="button" onClick={onSearch} disabled={!canSearch} title={uiText("Общий поиск (Ctrl+F)")}><ToolbarIcon name="search"/>{uiText("Поиск")}</button>
      <button type="button" className="text-quick" disabled={!canFormat} aria-haspopup="dialog"
        title={uiText("Оформить текст слайда или всей презентации")} onClick={onText}><ToolbarIcon name="text"/>{uiText("Текст")}</button>
      <button type="button" onClick={onEdit} disabled={!canEdit} title={uiText("Редактировать выбранный слайд (F2)")}><ToolbarIcon name="editor"/>{uiText("Редактор")}</button>
      <button type="button" onClick={onThemes} disabled={!canEdit} aria-haspopup="dialog" title={uiText("Темы слайдов и выходов")}><ToolbarIcon name="themes"/>{uiText("Темы")}</button>
      <button type="button" className="bible-quick" onClick={onBible} aria-pressed={bibleOpen} title={uiText("Открыть Библию (Ctrl+K)")}><ToolbarIcon name="bible"/>{uiText("Библия")}</button>
      <button type="button" onClick={() => pane === 'songs' ? document.querySelector<HTMLInputElement>('#output-songs input')?.focus() : onPane('songs')}
        className="song-quick" data-mode={songState} aria-description={summaries[songState]}
        aria-pressed={pane === 'songs'} aria-controls="output-songs" title={uiText("Поиск песен по словам и вокалу · ") + summaries[songState]}><ToolbarIcon name="songs"/>{uiText("По вокалу")}</button>
      {(['voice', 'translation'] as const).map(key => {
        const label = key === 'voice' ? uiText("Стих по речи") : uiText("Перевод")
        const summary = summaries[status[key]]
        return <button type="button" key={key} className="service-action" data-status={indicator(status[key])}
          onClick={() => onPane(key)} aria-pressed={pane === key} aria-controls={'output-' + key}
          aria-label={label} aria-description={summary} title={label + ' · ' + summary}>
          <ToolbarIcon name={key} status={summary}/>{label}
        </button>
      })}
    </div>
    <div className="operator-actions operator-output-actions">
      <DeskMenu/>
      <button type="button" onClick={onMedia} aria-expanded={mediaOpen} aria-controls="media-shelf" title={mediaOpen ? uiText("Скрыть медиатеку") : uiText("Открыть медиатеку")}><ToolbarIcon name="media"/>{uiText("Медиа")}</button>
      <button type="button" onClick={onOutputs} title={uiText("Настройка выходов")}><ToolbarIcon name="outputs"/>{uiText("Выходы")}</button>
    </div>
  </nav>
}
