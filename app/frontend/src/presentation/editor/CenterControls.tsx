import { closingQuote, uiText } from '../../i18n.ts'
import { AlignCenterHorizontal, AlignCenterVertical } from 'lucide-react'
import { useState } from 'react'
import type { SongLayout, TextBox } from '../../protocol'
import { centered } from './alignment'

interface Props {
  layout: SongLayout
  index: number
  change: (patch: Partial<TextBox>) => void
}

export function CenterControls({ layout, index, change }: Props) {
  const [relative, setRelative] = useState(-1)
  const objects = [layout.primary, ...layout.additional]
  const reference = objects[relative] && index !== relative ? relative : -1
  const target = objects[reference] ?? { x: 0, y: 0, width: layout.width, height: layout.height }
  return <div className="center-controls">
    <label>{uiText("Центрировать по")}<select value={reference} onChange={event => setRelative(Number(event.target.value))}>
      <option value={-1}>{uiText("Холсту")}</option>
      {objects.map((_, i) => i !== index && <option key={i} value={i}>{uiText("Блоку «Текст ")}{i + 1}{closingQuote}</option>)}
    </select></label>
    <button type="button" className="button" title={uiText("Центрировать по X")} aria-label={uiText("Центрировать по X")}
      onClick={() => change(centered(objects[index], target, 'x'))}><AlignCenterVertical size={15} />X</button>
    <button type="button" className="button" title={uiText("Центрировать по Y")} aria-label={uiText("Центрировать по Y")}
      onClick={() => change(centered(objects[index], target, 'y'))}><AlignCenterHorizontal size={15} />Y</button>
  </div>
}
