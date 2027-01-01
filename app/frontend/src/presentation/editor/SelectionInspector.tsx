import { uiText } from '../../i18n.ts'
import { AlignCenterHorizontal, AlignCenterVertical, Columns3, Rows3 } from 'lucide-react'
import type { SongLayout } from '../../protocol'
import { distribute, moveSelection, selectionBounds } from './selection'

interface Props {
  layout: SongLayout
  indices: number[]
  change: (layout: SongLayout) => void
  clear: () => void
}

export function SelectionInspector({ layout, indices, change, clear }: Props) {
  const bounds = selectionBounds(layout, indices)
  const horizontal = distribute(layout, indices, 'x')
  const vertical = distribute(layout, indices, 'y')
  return <section className="selection-inspector">
    <div className="object-heading">{uiText("Выбрано объектов · ")}{indices.length}</div>
    <span>{uiText("По центру холста")}</span>
    <div className="editor-grid">
      <button type="button" className="button" onClick={() =>
        change(moveSelection(layout, indices, (layout.width - bounds.width) / 2 - bounds.x, 0))}>
        <AlignCenterVertical size={15} />{uiText("По X")}</button>
      <button type="button" className="button" onClick={() =>
        change(moveSelection(layout, indices, 0, (layout.height - bounds.height) / 2 - bounds.y))}>
        <AlignCenterHorizontal size={15} />{uiText("По Y")}</button>
    </div>
    <span>{uiText("Равные интервалы")}</span>
    <div className="editor-grid">
      <button type="button" className="button" disabled={!horizontal} onClick={() => horizontal && change(horizontal)}>
        <Columns3 size={15} />{uiText("По ширине")}</button>
      <button type="button" className="button" disabled={!vertical} onClick={() => vertical && change(vertical)}>
        <Rows3 size={15} />{uiText("По высоте")}</button>
    </div>
    {indices.length < 3 ? <small>{uiText("Для распределения выберите ещё один объект.")}</small>
      : (!horizontal || !vertical) && <small>{uiText("Для распределения нужен свободный промежуток между крайними блоками.")}</small>}
    <button type="button" className="button" onClick={clear}>{uiText("Оставить один блок")}</button>
  </section>
}
