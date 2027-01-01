import { uiText } from '../../i18n.ts'
import { Eye, EyeOff, Lock, Plus, Type } from 'lucide-react'

interface Props {
  objects: { text: string; pinned?: boolean; hidden?: boolean }[]
  indices: number[]
  saving: boolean
  choose: (index: number, extend: boolean) => void
  toggle: (index: number) => void
}

export function ObjectList({ objects, indices, saving, choose, toggle }: Props) {
  return <section className="studio-objects" aria-label={uiText("Блоки на слайде")}>
    <h4>{uiText("Блоки на слайде ")}<span>{objects.length}</span></h4>
    <div className="object-list">
      {objects.map((box, i) => <div key={i} data-hidden={!!box.hidden}>
        <button type="button" data-object={i} disabled={saving} title={box.text}
          aria-label={uiText("Выбрать текст ") + (i + 1)} aria-pressed={indices.includes(i)} onClick={e => choose(i, e.shiftKey)}>
          {box.pinned ? <Lock size={14}/> : <Type size={14}/>}<span>{box.text || uiText("Текст ") + (i + 1)}</span>
        </button>
        {i > 0 && <button type="button" className="icon-button" disabled={saving} title={box.hidden ? uiText("Показать блок") : uiText("Скрыть блок")}
          aria-label={(box.hidden ? uiText("Показать блок ") : uiText("Скрыть блок ")) + (i + 1)} onClick={() => toggle(i)}>{box.hidden ? <EyeOff size={15}/> : <Eye size={15}/>}</button>}
      </div>)}
    </div>
  </section>
}

export function EmptySelection({ add, disabled }: { add: () => void; disabled: boolean }) {
  return <div className="empty-tools">
    <button type="button" className="button" onClick={add} disabled={disabled}>
      <Plus size={16} />{uiText("Добавить текст")}</button>
    <p>{uiText("Выберите текст на холсте, чтобы изменить его оформление.")}</p>
  </div>
}
