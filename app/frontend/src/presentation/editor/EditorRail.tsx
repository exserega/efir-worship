import { uiText } from '../../i18n.ts'
import { GalleryHorizontalEnd, Plus, SlidersHorizontal, SwatchBook, Type } from 'lucide-react'

const tools = [
  ['slides', uiText("Слайды"), GalleryHorizontalEnd],
  ['lyrics', uiText("Текст"), Type],
  ['styles', uiText("Стили"), SwatchBook],
  ['insert', uiText("Вставка"), Plus],
  ['properties', uiText("Слайд"), SlidersHorizontal],
] as const

// «Расположение» и «Проверку» открывают кнопки рядом с холстом.
export type Panel = typeof tools[number][0] | 'text' | 'check' | 'closed' | 'effects' | 'motion'

export function EditorRail({ panel, open }: { panel: Panel; open: (panel: Panel) => void }) {
  return <nav className="editor-rail" aria-label={uiText("Инструменты редактора")}>
    {tools.map(([id, label, Icon]) => <button key={id} type="button" aria-pressed={panel === id}
      onClick={() => open(panel === id ? 'closed' : id)}>
      <Icon size={22} strokeWidth={1.65} />{label}
    </button>)}
  </nav>
}
