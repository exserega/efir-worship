import { uiText } from '../../i18n.ts'
import { SlidersHorizontal } from 'lucide-react'
import { useRef } from 'react'
import type { SceneObject, SongLayout } from '../../protocol'
import { CenterControls } from '../editor/CenterControls'
import { FramePosition } from '../editor/FramePosition'
import { Metric, ObjectInspector } from '../editor/ObjectInspector'
import type { BoxPatch } from '../editor/songObjects'

export function ThemePlace({ layout,index,text,shape,autoHeight,change }:{
  layout:SongLayout; index:number; text:string; shape?:SceneObject; autoHeight:boolean
  change:(patch:BoxPatch & Partial<SceneObject>, group?:string) => void
}) {
  const field = useRef<HTMLTextAreaElement>(null)
  const box = index > 0 ? layout.additional[index-1] : layout.primary
  const set = (patch:BoxPatch) => change(patch,Object.keys(patch).join())
  return <section className="studio-inspector" aria-label={uiText("Расположение")}>
    <div className="studio-pane-heading"><h3><SlidersHorizontal size={15}/>{uiText("Расположение")}</h3></div>
    <div className="studio-fields">
      {index < 0 ? <p className="empty-tools">{uiText("Выберите один текст или фигуру на холсте.")}</p> :
        shape && shape.kind !== 'caption' ? <div className="object-inspector">
          <FramePosition layout={layout} box={box} change={set}/>
          <CenterControls layout={layout} index={index} change={set}/>
          <div className="frame-angle">
            <Metric label={uiText("Угол, °")} value={box.rotation ?? 0} min={-180} max={180} onChange={rotation => set({ rotation })}/>
            <button type="button" className="button" disabled={!box.rotation} onClick={() => set({ rotation:0 })}>{uiText("Сбросить угол")}</button>
          </div>
          <div className="editor-grid">
            <Metric label="X" value={box.x} onChange={x => set({ x })}/>
            <Metric label="Y" value={box.y} onChange={y => set({ y })}/>
            <Metric symbol={uiText("Ш")} label={uiText("Ширина")} min={1} max={32768} value={box.width} onChange={width => set({ width })}/>
            <Metric symbol={uiText('В', 'height')} label={uiText("Высота")} min={1} max={32768} value={box.height} onChange={height => set({ height })}/>
          </div>
        </div> : <>
          <ObjectInspector key={index} layout={layout} index={index} box={box} text={text} field={field} autoHeight={autoHeight}
            disabled={false} change={set}/>
          {!shape && <p className="empty-tools">{uiText("Слова нужны только для примерки. В теме хранится оформление.")}</p>}
        </>}
    </div>
  </section>
}
