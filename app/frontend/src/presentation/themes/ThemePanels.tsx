import { uiText } from '../../i18n.ts'
import { Circle, Copy, ChevronDown, ChevronUp, Eye, EyeOff, Minus, Pause, Play, RectangleHorizontal, Square, Trash2, Type, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { SceneObject, SlideStyle } from '../../protocol'
import { effectStyle } from '../../display/effectStyle'
import { fontFamily } from '../../display/fonts'
import { themes } from '../SlideAppearance'
import { labelOf, names, type Layer } from './sceneDraft'
import type { Footage } from './useFootage'
import { looks, type Look } from './worship'

export const shapeIcons = { caption:Type,rect:RectangleHorizontal,ellipse:Circle,frame:Square,ring:Circle,line:Minus }
const details = {
  caption:uiText("Название церкви, дата или подпись"), rect:uiText("Подложка под текст"), ellipse:uiText("Залитый круг или овал"),
  frame:uiText("Контур прямоугольника"), ring:uiText("Контур круга"), line:uiText("Разделитель между строками"),
}
const kinds = Object.keys(names) as SceneObject['kind'][]

function Panel({ title,close,children }:{ title:string; close:() => void; children:ReactNode }) {
  return <section className="design-panel" aria-label={title}>
    <header className="studio-pane-heading"><h3>{title}</h3>
      <button type="button" className="icon-button" aria-label={uiText("Закрыть панель")} onClick={close}><X size={17}/></button></header>
    {children}
  </section>
}

export function LooksPanel({ single,apply,close }:{ single:boolean; apply:(look:Look, single:boolean) => void; close:() => void }) {
  const [own,scope] = useState(false)
  const block = single && own
  return <Panel title={uiText("Стили")} close={close}>
    <div className="scope-switch" role="group" aria-label={uiText("Куда применить")}>
      <button type="button" aria-pressed={!block} onClick={() => scope(false)}>{uiText("Весь макет")}</button>
      <button type="button" aria-pressed={block} disabled={!single} onClick={() => scope(true)}>{uiText("Выбранный текст")}</button>
    </div>
    <div className="style-list look-list">
      <p>{uiText("Готовые сочетания шрифта, цвета и эффектов. Выберите близкое и доработайте.")}</p>
      <div className="look-grid">{looks.map(look => <button key={look.name} type="button" onClick={() => apply(look,block)}>
        <b style={{ ...effectStyle(look.effects),fontFamily:fontFamily(look.font!),fontStyle:look.italic ? 'italic' : 'normal',
          fontWeight:look.bold === false ? 400 : 700,color:look.color,textTransform:look.caps ? 'uppercase' : 'none' }}>{uiText("Свет")}</b>
        <span>{look.name}</span></button>)}</div>
    </div>
  </Panel>
}

export function ShapesPanel({ full,insert,close }:{ full:boolean; insert:(kind:SceneObject['kind']) => void; close:() => void }) {
  return <Panel title={uiText("Вставка")} close={close}>
    <div className="insert-list">
      <p>{uiText("Повторится на каждом слайде с этим макетом.")}</p>
      {kinds.map(kind => {
        const Icon = shapeIcons[kind]
        return <button key={kind} type="button" aria-label={names[kind]} disabled={full} onClick={() => insert(kind)}>
          <Icon size={22} strokeWidth={1.65}/><span><strong>{names[kind]}</strong><small>{details[kind]}</small></span></button>
      })}
      {full && <p role="status">{uiText("В макете уже 32 фигуры. Удалите лишние.")}</p>}
    </div>
  </Panel>
}

export interface LayerCommands {
  select:(index:number, extend:boolean) => void
  toggle:(index:number) => void
  move:(step:number) => void
  copy:() => void
  remove:() => void
}

export function LayersPanel({ blocks,texts,indices,full,commands,close }:{
  blocks:Layer[]; texts:number; indices:number[]; full:boolean; commands:LayerCommands; close:() => void
}) {
  // Как на кадре: верхняя строка списка лежит поверх остальных.
  const order = [...blocks.keys()].sort((a,b) => a >= texts && b >= texts ? b-a : a-b)
  const at = indices.length === 1 && indices[0] >= texts ? indices[0] : -1
  return <Panel title={uiText("Слои")} close={close}>
    <div className="layer-list"><div className="object-list">
      {order.map(i => {
        const box = blocks[i]
        const shape = 'kind' in box
        const Icon = shape ? shapeIcons[box.kind] : Type
        return <div key={i} data-hidden={!!box.hidden}>
          <button type="button" aria-pressed={indices.includes(i)} onClick={e => commands.select(i,e.shiftKey)}>
            <Icon size={15}/><span>{labelOf(box,i)}</span></button>
          {shape && <button type="button" className="icon-button" aria-label={(box.hidden ? uiText("Показать · ") : uiText("Скрыть · "))+labelOf(box,i)}
            title={box.hidden ? uiText("Показать") : uiText("Скрыть")} onClick={() => commands.toggle(i)}>
            {box.hidden ? <EyeOff size={15}/> : <Eye size={15}/>}</button>}
        </div>
      })}
    </div>
      <div className="layer-actions" role="group" aria-label={uiText("Порядок слоёв")}>
        <button type="button" className="button" disabled={at < 0 || at === blocks.length-1} onClick={() => commands.move(1)}><ChevronUp size={16}/>{uiText("Выше")}</button>
        <button type="button" className="button" disabled={at <= texts-1 || at === texts} onClick={() => commands.move(-1)}><ChevronDown size={16}/>{uiText("Ниже")}</button>
        <button type="button" className="button" disabled={at < 0 || full} onClick={commands.copy}><Copy size={15}/>{uiText("Дублировать")}</button>
        <button type="button" className="button" disabled={at < 0} onClick={commands.remove}><Trash2 size={15}/>{uiText("Удалить")}</button>
      </div>
      <p>{uiText("Текст песни всегда лежит поверх фигур.")}</p>
    </div>
  </Panel>
}

export function BackdropPanel({ theme,choose,footage,saved,save,close }:{
  theme:SlideStyle['theme']; choose:(theme:SlideStyle['theme']) => void; footage:Footage
  saved?:string; save:(id?:string) => void; close:() => void
}) {
  const { id,list,file,error,playing } = footage
  return <Panel title={uiText("Фон")} close={close}>
    <div className="backdrop-panel">
      <h4>{uiText("Цвет под текстом")}</h4>
      <div className="backdrop-colors" role="group" aria-label={uiText("Цвет под текстом")}>
        {themes.map(t => <button type="button" key={t.id} aria-pressed={theme === t.id} onClick={() => choose(t.id)}>
          <i className="theme-choice" data-theme={t.id}/>{t.id === 'original' ? uiText("Прозрачный") : t.label}</button>)}
      </div>
      {theme !== 'original' && <p>{uiText("Цвет закроет футаж. Для показа поверх видео выберите прозрачный.")}</p>}
      <h4>{uiText("Проверить на футаже")}</h4>
      <select aria-label={uiText("Футаж для примерки")} value={file ? file.id : ''} onChange={e => footage.pick(e.target.value)}>
        <option value="">{uiText("Без футажа")}</option>
        {file && !list.includes(file) && <option value={file.id}>{file.name}</option>}
        {list.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
      {file?.kind === 'video' && <button type="button" className="button" onClick={footage.toggle}>
        {playing ? <><Pause size={15}/>{uiText("Пауза футажа")}</> : <><Play size={15}/>{uiText("Смотреть футаж")}</>}</button>}
      {error && <p role="status">{error}</p>}
      <label className="backdrop-save"><input type="checkbox" checked={!!saved} disabled={!saved && !file}
        onChange={e => save(e.target.checked ? file?.id : undefined)}/>{uiText("Хранить фон вместе с темой")}</label>
      <p>{saved ? saved === (file?.id ?? id) ? uiText("Фон включится со слайдом, если при применении темы отметить «Применить медиа темы».")
        : uiText("С темой хранится другой фон. Снимите и снова поставьте отметку, чтобы заменить его.")
        : uiText("Без отметки футаж виден только здесь.")}</p>
    </div>
  </Panel>
}
