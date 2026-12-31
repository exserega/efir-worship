import { Blend, ChevronDown, ChevronUp, Copy, Move, Spline, Trash2 } from 'lucide-react'
import type { SceneObject } from '../../protocol'
import { InkPicker } from '../editor/InkPicker'
import { Metric } from '../editor/ObjectInspector'
import { ToolMenu } from '../editor/ToolMenu'
import { names } from './sceneDraft'
import { shapeIcons, type LayerCommands } from './ThemePanels'

// Панель над холстом для плашек, рамок и линий. Текст получает общие инструменты редактора слайдов.
export function ShapeTools({ shape,change,arrange }:{
  shape:SceneObject; change:(patch:Partial<SceneObject>, group?:string) => void; arrange:() => void
}) {
  const Icon = shapeIcons[shape.kind]
  const outline = shape.kind === 'frame' || shape.kind === 'ring'
  const corners = shape.kind === 'rect' || shape.kind === 'frame'
  return <fieldset className="text-tools shape-tools">
    <strong><Icon size={16}/>{names[shape.kind]}</strong>
    <div className="tool-set">
      <InkPicker label="Цвет фигуры" icon={<Icon size={17}/>} color={shape.color} change={color => change({ color },'color')}/>
      {(outline || corners) && <ToolMenu label="Контур и углы" icon={<Spline size={17}/>}>
        {outline && <Metric label="Толщина, px" min={1} max={100} value={shape.stroke} onChange={stroke => change({ stroke },'stroke')}/>}
        {corners && <label>Скругление <output>{shape.radius}%</output><input type="range" aria-label="Скругление" min={0} max={50}
          value={shape.radius} onChange={e => change({ radius:e.target.valueAsNumber },'radius')}/></label>}
      </ToolMenu>}
      <ToolMenu label="Прозрачность" icon={<Blend size={17}/>}>
        <label>Непрозрачность <output>{shape.opacity ?? 100}%</output><input type="range" aria-label="Непрозрачность фигуры" min={0} max={100}
          value={shape.opacity ?? 100} onChange={e => change({ opacity:e.target.valueAsNumber },'opacity')}/></label>
      </ToolMenu>
    </div>
    <button className="button tool-caption" type="button" aria-label="Расположение" title="Расположение" onClick={arrange}>
      <Move size={16}/><span>Расположение</span></button>
  </fieldset>
}

export function LayerTools({ first,last,full,commands }:{ first:boolean; last:boolean; full:boolean; commands:LayerCommands }) {
  return <div className="text-tools"><div className="tool-set">
    <button type="button" className="icon-button" aria-label="Слой выше" title="Слой выше" disabled={last} onClick={() => commands.move(1)}><ChevronUp size={17}/></button>
    <button type="button" className="icon-button" aria-label="Слой ниже" title="Слой ниже" disabled={first} onClick={() => commands.move(-1)}><ChevronDown size={17}/></button>
    <button type="button" className="icon-button" aria-label="Дублировать" title="Дублировать (Ctrl+D)" disabled={full} onClick={commands.copy}><Copy size={16}/></button>
    <button type="button" className="icon-button" aria-label="Удалить слой" title="Удалить (Delete)" onClick={commands.remove}><Trash2 size={16}/></button>
  </div></div>
}
