import { useFeatures } from '../../transport/features'
import { uiText } from '../../i18n.ts'
import { FilePlus2, Globe, ListPlus, Music2, Type, Video, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface InsertCommands {
  song: () => void
  next?: () => void
  blank: () => void
  text?: () => void
  feed: (kind: 'camera' | 'web') => void
}

export function InsertPanel({ commands, full, saving, close }: { commands: InsertCommands; full: boolean; saving: boolean; close: () => void }) {
  const { song, next, blank, text, feed } = commands
  const features = useFeatures()
  const items: [string, string, LucideIcon, (() => void) | undefined, boolean?][] = [
    [uiText("Песня"), uiText("Вставить слова и разбить на слайды"), Music2, song, full],
    [uiText("Следующий слайд песни"), uiText("Пустой слайд в том же стиле"), ListPlus, next, full],
    [uiText("Пустой слайд"), uiText("Объявление или заголовок"), FilePlus2, blank, full],
    [uiText("Текст"), uiText("Ещё один блок на этом слайде"), Type, text],
    [uiText("Видео"), uiText("Камера или видеовход"), Video, () => feed('camera')],
    [uiText("Веб"), uiText("Страница из интернета"), Globe, features?.web === false ? undefined : () => feed('web')],
  ]
  return <section className="design-panel insert-panel" aria-label={uiText("Вставка")}>
    <header className="studio-pane-heading"><h3>{uiText("Вставка")}</h3>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть панель")} onClick={close}><X size={17}/></button></header>
    <div className="insert-list">
      {items.map(([name, detail, Icon, run, blocked]) => run && <button key={name} type="button" aria-label={name} disabled={saving || blocked} onClick={run}>
        <Icon size={22} strokeWidth={1.65}/><span><strong>{name}</strong><small>{detail}</small></span></button>)}
    </div>
  </section>
}
