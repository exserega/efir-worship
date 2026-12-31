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
  const items: [string, string, LucideIcon, (() => void) | undefined, boolean?][] = [
    ['Песня', 'Вставить слова и разбить на слайды', Music2, song, full],
    ['Следующий слайд песни', 'Пустой слайд в том же стиле', ListPlus, next, full],
    ['Пустой слайд', 'Объявление или заголовок', FilePlus2, blank, full],
    ['Текст', 'Ещё один блок на этом слайде', Type, text],
    ['Видео', 'Камера или видеовход', Video, () => feed('camera')],
    ['Веб', 'Страница из интернета', Globe, () => feed('web')],
  ]
  return <section className="design-panel insert-panel" aria-label="Вставка">
    <header className="studio-pane-heading"><h3>Вставка</h3>
      <button type="button" className="icon-button" aria-label="Закрыть панель" onClick={close}><X size={17}/></button></header>
    <div className="insert-list">
      {items.map(([name, detail, Icon, run, blocked]) => run && <button key={name} type="button" aria-label={name} disabled={saving || blocked} onClick={run}>
        <Icon size={22} strokeWidth={1.65}/><span><strong>{name}</strong><small>{detail}</small></span></button>)}
    </div>
  </section>
}
