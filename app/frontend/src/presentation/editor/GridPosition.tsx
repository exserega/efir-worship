import { uiText } from '../../i18n.ts'
import { Crosshair } from 'lucide-react'
import type { SongLayout } from '../../protocol'
import { intervals, stack } from './songStack'
import { Metric } from './ObjectInspector'
import { moveSelection, selectionBounds } from './selection'

export function GridPosition({ layout, change }: {
  layout: SongLayout
  change: (result: SongLayout, key?: string) => void
}) {
  const boxes = [layout.primary, ...layout.additional]
  const ids = boxes.flatMap((box, i) => box.hidden ? [] : [i]).sort((a, b) => boxes[a].y - boxes[b].y)
  if (!ids.length || ids.some(i => boxes[i].pinned)) return null
  const bounds = selectionBounds(layout, ids)
  const gap = intervals(ids.map(id => boxes[id]))[0]
  function center() {
    change(moveSelection(layout, ids, (layout.width - bounds.width) / 2 - bounds.x,
      (layout.height - bounds.height) / 2 - bounds.y), 'grid-center')
  }
  return <div className="grid-position">
    <button type="button" className="button" title={uiText("Центрировать видимые блоки вместе по X и Y")} onClick={center}>
      <Crosshair size={15}/>{uiText("В центр")}
    </button>
    {gap !== undefined && <Metric label={ids.length > 2 ? uiText("Равный интервал") : uiText("Между блоками")} value={gap} min={Math.min(0, gap)} max={layout.height}
      onChange={value => {
        change(stack(layout, layout, value), 'grid-gap')
      }}/>}
  </div>
}
