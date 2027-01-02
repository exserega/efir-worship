import { uiText } from '../i18n.ts'
import { useState } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Bold, Copy, Trash2, ArrowDown, ArrowUp } from 'lucide-react'
import { bundledFonts } from '../display/fonts'
import type { CanvasBlock } from './types'
import { objectNames } from './types'

interface Props {
  block: CanvasBlock; index: number; count: number
  patch: (value: Partial<Omit<CanvasBlock,'source'>>) => void
  reorder: (direction: number) => void; duplicate: () => void; remove: () => void
}

function NumberField({ name, value, change }: { name: string; value: number; change: (v: number) => void }) {
  const [editing, set] = useState<string>()
  return <label>{name}<input type="number" value={editing ?? value} onChange={e => set(e.target.value)}
    onBlur={() => {
      if (editing && Number.isFinite(+editing)) change(+editing)
      set(undefined)
    }}
    onKeyDown={e => {
      if (e.key === 'Enter') e.currentTarget.blur()
      if (e.key === 'Escape') { e.preventDefault(); set(undefined) }
    }}/></label>
}

export function StageInspector({ block, index, count, patch, reorder, duplicate, remove }: Props) {
  return <div className="stage-inspector">
    <h3>{objectNames[block.source]}</h3>
    <div className="stage-icons">
      <button title={uiText("На слой выше")} disabled={index === count-1} onClick={() => reorder(1)}><ArrowUp/></button>
      <button title={uiText("На слой ниже")} disabled={!index} onClick={() => reorder(-1)}><ArrowDown/></button>
      <button title={uiText("Дублировать блок")} disabled={count >= 40} onClick={duplicate}><Copy/></button>
      <button title={uiText("Удалить блок")} onClick={remove}><Trash2/></button>
    </div>
    <div className="stage-fields">
      {([['x','X'], ['y','Y'], ['width',uiText("Ширина")], ['height',uiText("Высота")]] as const).map(([key, name]) =>
        <NumberField key={key} name={name} value={block[key]} change={v => patch({[key]:v})}/>)}
    </div>
    {block.source === 'text' && <label>{uiText("Надпись")}<textarea rows={3} maxLength={500} value={block.text}
      onChange={e => patch({ text: e.target.value })}/></label>}
    {!['slide','next_slide','image','rectangle','ellipse','video'].includes(block.source) && <>
      <label>{uiText("Шрифт")}<select value={block.font} onChange={e => patch({font:e.target.value})}>
        {[...bundledFonts,'Segoe UI','Arial','Georgia'].map(font => <option key={font}>{font}</option>)}
      </select></label>
      <div className="stage-fields">
        <NumberField name={uiText('Размер')} value={block.size} change={size => patch({size})}/>
        <label>{uiText("Цвет текста")}<input type="color" value={block.color} onChange={e => patch({color:e.target.value})}/></label>
      </div>
      <div className="stage-icons">
        <button title={uiText("Полужирный")} aria-pressed={block.bold} onClick={() => patch({bold:!block.bold})}><Bold/></button>
        {([['left',uiText("По левому краю"),AlignLeft], ['center',uiText("По центру"),AlignCenter], ['right',uiText("По правому краю"),AlignRight]] as const)
          .map(([align,title,Icon]) => <button key={align} title={title} aria-pressed={block.align === align}
            onClick={() => patch({align})}><Icon/></button>)}
      </div>
      <p>{uiText("Длинный текст автоматически уменьшается до размера блока.")}</p>
      {block.source === 'timer' && <p>{uiText("Таймер выбирается отдельно для каждого экрана во вкладке «Сцена».")}</p>}
    </>}
  </div>
}
