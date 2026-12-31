import type { SongLayout } from '../../protocol'
import type { alignDrag } from './alignment'

export type Feedback = ReturnType<typeof alignDrag>

export function DragGuides({ feedback, layout }: { feedback: Feedback; layout: SongLayout }) {
  return <>
  {feedback.intervals.map(({ axis, starts, cross, length }) => starts.map((start, i) =>
    <span className={'gap-guide gap-' + axis} key={axis + i} style={axis === 'x' ? {
      left: start * 100 / layout.width + '%', width: length * 100 / layout.width + '%',
      top: cross * 100 / layout.height + '%',
    } : {
      top: start * 100 / layout.height + '%', height: length * 100 / layout.height + '%',
      left: cross * 100 / layout.width + '%',
    }}><b>{+length.toFixed(1)}</b></span>))}
  {feedback.guides.x && <i className="snap-line snap-x" data-source={feedback.guides.x.source}
    style={{ left: 'min(calc(100% - 1px), ' + feedback.guides.x.value * 100 / layout.width + '%)' }} />}
  {feedback.guides.y && <i className="snap-line snap-y" data-source={feedback.guides.y.source}
    style={{ top: 'min(calc(100% - 1px), ' + feedback.guides.y.value * 100 / layout.height + '%)' }} />}
  </>
}
