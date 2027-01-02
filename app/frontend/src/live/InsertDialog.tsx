import { useFeatures } from '../transport/features'
import { uiText } from '../i18n.ts'
import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { Globe, Maximize, Plus, Trash2, Video, X } from 'lucide-react'
import type { Material, InputFrame } from '../protocol'
import { SlideContent } from '../display/SlideContent'
import { defaultStyle } from '../presentation/SlideAppearance'
import { slideRatio } from '../presentation/editor/songObjects'
import { type Source, useInputs } from '../transport/liveInputs'
import { inputBounds, InputMode } from './InputPicture'
import { Inputs } from './Inputs'
import './insert.css'

type Props = {
  material: Material
  kind: InputFrame['kind']
  close: () => void
  apply: (frames: InputFrame[]) => void
}

const clamp = (n: number, low: number, high: number) => Math.round(Math.max(low, Math.min(high, n)) * 100) / 100
type Drag = { frame: InputFrame; x: number; y: number; edge: string; bounds: DOMRect }

export function InsertDialog({ material, kind, close, apply }: Props) {
  const features = useFeatures()
  const dialog = useRef<HTMLDialogElement>(null)
  const drag = useRef<Drag | null>(null)
  const { sources, connections } = useInputs()
  const [frames, set] = useState(material.style?.feeds ?? [])
  const [selected, choose] = useState(frames.find(f => f.kind === kind)?.id)
  const [creating, add] = useState<InputFrame['kind'] | undefined>(selected ? undefined : kind)
  const frame = frames.find(f => f.id === selected)
  const style = { ...(material.style ?? defaultStyle), feeds: frames }
  const ratio = slideRatio(material)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  function pick(id?: string) {
    add(undefined)
    choose(id)
  }
  function patch(item: InputFrame, changes: Partial<InputFrame>) {
    set(list => list.map(f => f.id === item.id ? { ...f, ...changes } : f))
  }
  function insert(source: Source) {
    const id = crypto.randomUUID()
    const web = source.kind === 'web'
    set([...frames, { id, source: source.id, kind: web ? 'web' : 'camera', name: source.name,
      x: 25, y: 25, width: 50, height: 50, zoom: 1, fit: web ? 'contain' : 'cover', front: false }])
    pick(id)
  }
  function start(event: PointerEvent<HTMLButtonElement>, item: InputFrame) {
    if (event.button !== 0 || drag.current) return
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus()
    pick(item.id)
    drag.current = { frame:item, edge:(event.target as HTMLElement).dataset.edge ?? '',
      x:event.clientX, y:event.clientY, bounds:event.currentTarget.parentElement!.getBoundingClientRect() }
  }
  function move(event: PointerEvent<HTMLButtonElement>) {
    if (!drag.current || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const { frame:f, edge, x, y, bounds } = drag.current
    const dx = (event.clientX - x) * 100 / bounds.width
    const dy = (event.clientY - y) * 100 / bounds.height
    if (!edge) {
      const left = clamp(f.x + dx, 0, 100 - f.width)
      const top = clamp(f.y + dy, 0, 100 - f.height)
      const cx = (100 - f.width) / 2, cy = (100 - f.height) / 2
      patch(f, { x:!event.altKey && Math.abs(left-cx)<1 ? cx : left,
        y:!event.altKey && Math.abs(top-cy)<1 ? cy : top })
      return
    }
    const right = f.x + f.width, bottom = f.y + f.height
    const left = edge.endsWith('w') ? clamp(f.x + dx, 0, right-3) : f.x
    const top = edge.startsWith('n') ? clamp(f.y + dy, 0, bottom-3) : f.y
    patch(f, { x:left, y:top, width:clamp(right-left + (edge.endsWith('e') ? dx : 0),3,100-left),
      height:clamp(bottom-top + (edge.startsWith('s') ? dy : 0),3,100-top) })
  }

  return <dialog ref={dialog} className="insert-dialog" aria-label={uiText("Вставка в слайд")}
    onKeyDown={e => e.stopPropagation()} onCancel={e => { e.preventDefault(); e.stopPropagation(); close() }}>
    <header><h2>{uiText("Вставка в слайд")}</h2>
      <button type="button" disabled={frames.length >= 6} aria-pressed={creating === 'camera'}
        onClick={() => add('camera')}><Video size={16}/>{uiText("Видеоввод")}</button>
      {features?.web !== false && <button type="button" disabled={frames.length >= 6} aria-pressed={creating === 'web'}
        onClick={() => add('web')}><Globe size={16}/>{uiText("Веб-страница")}</button>}
      <button type="button" aria-label={uiText("Закрыть вставку")} onClick={close}><X size={16}/></button>
    </header>
    <div className="insert-body">
      <div className="insert-well">
        <div className="insert-board" style={{ aspectRatio:ratio, width:'min(100cqw, ' + 100*ratio + 'cqh)' }}>
          <InputMode.Provider value="preview"><SlideContent material={{ ...material, style }}/></InputMode.Provider>
          {frames.map(item => <button key={item.id} type="button" className="input-box" style={inputBounds(item)}
            aria-label={uiText("Рамка ") + item.name} aria-pressed={!creating && item.id === selected}
            onPointerDown={e => start(e,item)} onPointerMove={move}
            onLostPointerCapture={() => { drag.current = null }}
            onKeyDown={event => {
              const step = event.shiftKey ? 2 : .25
              if (!event.key.startsWith('Arrow')) return
              event.preventDefault()
              pick(item.id)
              patch(item, {
                x:clamp(item.x + (event.key === 'ArrowRight' ? step : event.key === 'ArrowLeft' ? -step : 0),0,100-item.width),
                y:clamp(item.y + (event.key === 'ArrowDown' ? step : event.key === 'ArrowUp' ? -step : 0),0,100-item.height),
              })
            }}>
            {!creating && item.id === selected && ['nw','ne','sw','se'].map(edge =>
              <i key={edge} data-edge={edge} style={{cursor:edge + '-resize'}}/>)}
          </button>)}
        </div>
      </div>
      <aside>
        {frames.length > 0 && <div className="insert-list">{frames.map(item =>
          <button type="button" key={item.id} aria-pressed={!creating && item.id === selected}
            onClick={() => pick(item.id)}>{item.kind === 'web' ? <Globe size={15}/> : <Video size={15}/>}
            {sources.find(s => s.id === item.source)?.name ?? item.name}</button>)}</div>}
        {creating ? <Inputs key={creating} initial={creating === 'web' ? 'web' : 'phone'} onSelect={insert}/> :
          frame ? <div className="insert-properties">
            <label>{uiText("Источник")}<select value={frame.source} onChange={event => {
              const source = sources.find(s => s.id === event.target.value)
              if (source) patch(frame, {source:source.id,name:source.name})
            }}>
              {!sources.some(s => s.id === frame.source) && <option value={frame.source}>{frame.name}{uiText(" · отсутствует")}</option>}
              {sources.filter(s => (s.kind === 'web') === (frame.kind === 'web')).map(s =>
                <option key={s.id} value={s.id}>{s.name}</option>)}
            </select></label>
            {!connections.has(frame.source) && <p>{uiText("Вход отключён. Подключите его в настройках видеоввода.")}</p>}
            <label>{uiText("Заполнение")}<select value={frame.fit} onChange={e => patch(frame,{fit:e.target.value as InputFrame['fit']})}>
              <option value="contain">{uiText("Вписать целиком")}</option><option value="cover">{uiText("Заполнить рамку")}</option>
            </select></label>
            <label>{uiText("Масштаб · ")}{Math.round(frame.zoom*100)}%
              <input type="range" min={1} max={4} step={.05} value={frame.zoom}
                onChange={e => patch(frame,{zoom:e.target.valueAsNumber})}/></label>
            <label><input type="checkbox" checked={frame.front} onChange={e => patch(frame,{front:e.target.checked})}/>{uiText("Поверх текста")}</label>
            <button type="button" onClick={() => patch(frame,{x:0,y:0,width:100,height:100})}>
              <Maximize size={16}/>{uiText("На весь слайд")}</button>
            <button type="button" onClick={() => { const rest = frames.filter(f => f.id !== selected); set(rest); pick(rest[0]?.id) }}>
              <Trash2 size={16}/>{uiText("Убрать со слайда")}</button>
            <p>{uiText("Перетащите рамку или потяните за угол. Стрелки двигают рамку точнее.")}</p>
          </div> : <button type="button" onClick={() => add(kind)}><Plus size={15}/>{uiText("Добавить объект")}</button>}
      </aside>
    </div>
    <footer><span>{uiText("Предпросмотр · ")}{frames.length}{uiText(" из 6")}</span>
      <button type="button" onClick={close}>{uiText("Отмена")}</button>
      <button type="button" className="live-primary" onClick={() => apply(frames)}>{uiText("Применить")}</button>
    </footer>
  </dialog>
}
