import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Circle, Clock, Eye, Image, Redo2, Save, Square, Type, Undo2 } from 'lucide-react'
import { block, clampBlock } from '../stage/layout'
import { StageHandles } from '../stage/StageHandles'
import { StageInspector } from '../stage/StageInspector'
import { objectNames } from '../stage/types'
import type { MediaAsset } from '../media/types'
import { PropCanvas } from './PropCanvas'
import { PropSettings } from './PropSettings'
import { PropMedia } from './PropMedia'
import type { Prop, PropBlock } from './types'
import '../stage/studio.css'

type Props = {
  initial: Prop; enabled: boolean; error: string; close: () => void; save: (item: Prop) => Promise<void>
}
export function PropStudio({ initial, enabled, error, close, save }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [item, set] = useState(initial)
  const [past, undo] = useState<Prop[]>([])
  const [future, redo] = useState<Prop[]>([])
  const [selection, select] = useState(0)
  const [media, browse] = useState(false)
  const [preview, show] = useState<number>()
  const { blocks } = item
  const full = blocks.length >= 40
  const index = Math.max(0, Math.min(selection, blocks.length - 1))
  const current = blocks[index]
  const dirty = JSON.stringify(item) !== JSON.stringify(initial)
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => { if (dirty) e.preventDefault() }
    window.addEventListener('beforeunload',guard)
    return () => window.removeEventListener('beforeunload',guard)
  }, [dirty])

  function record(before: Prop) {
    undo(list => [...list.slice(-79), before])
    redo([])
  }
  function change(values: Partial<Prop>) {
    record(item)
    set({...item,...values})
  }
  function travel(back: boolean) {
    const value = (back ? past : future).at(-1)
    if (!value) return
    undo(back ? past.slice(0,-1) : [...past,item])
    redo(back ? [...future,item] : future.slice(0,-1))
    set(value)
  }
  function patch(values: Partial<PropBlock>) {
    change({blocks:blocks.map((b,i) => i === index ? clampBlock({...b,...values}) : b)})
  }
  function append(value: PropBlock) {
    if (full) return
    change({blocks:[...blocks, value]})
    select(blocks.length)
    browse(false)
  }
  function add(source: PropBlock['source'], file?: MediaAsset) {
    const size = file ? {x:0,y:0,width:1920,height:1080} : {}
    append({...block('text',blocks.length,size), source, text:source === 'text' ? uiText("Надпись") : '',
      opacity:100, fit:'contain', asset_id:file?.id ?? null})
  }
  function duplicate() {
    if (current) append(clampBlock({...current,id:crypto.randomUUID(),x:current.x+26,y:current.y+26}))
  }
  function reorder(delta: number) {
    const next = [...blocks]
    next.splice(index,1)
    next.splice(index+delta,0,current)
    change({blocks:next})
    select(index+delta)
  }
  function remove() { change({blocks:blocks.filter(b => b !== current)}) }
  function leave() { if (!dirty || confirm(uiText("Закрыть оверлей без сохранения?"))) close() }

  return <dialog ref={dialog} className="stage-studio prop-studio" aria-label={uiText("Редактор оверлея")}
    onCancel={e => { e.preventDefault(); if (preview) show(undefined); else if (media) browse(false); else leave() }}
    onKeyDown={e => {
      e.stopPropagation()
      const ctrl = e.ctrlKey || e.metaKey
      if (ctrl && e.code === 'KeyS') {
        e.preventDefault()
        if (e.target instanceof HTMLInputElement) e.target.blur()
        requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>('[data-save]')?.click())
        return
      }
      if (preview || (e.target as HTMLElement).closest('input,textarea,select')) return
      if (ctrl && ['KeyD','KeyZ','KeyY'].includes(e.code)) {
        e.preventDefault()
        if (e.code === 'KeyD') duplicate()
        else travel(e.code === 'KeyZ' && !e.shiftKey)
      } else if (current && e.key === 'Delete') remove()
      else if (current && e.key.startsWith('Arrow')) {
        e.preventDefault()
        const n = e.shiftKey ? 10 : 1
        patch({x:current.x+(e.key==='ArrowLeft' ? -n : e.key==='ArrowRight' ? n : 0),
          y:current.y+(e.key==='ArrowUp' ? -n : e.key==='ArrowDown' ? n : 0)})
      }
    }}>
    <header>
      <button onClick={leave}><ArrowLeft/>{uiText("К пульту")}</button>
      <strong>{uiText("Оверлей")}</strong>
      <input aria-label={uiText("Название оверлея")} maxLength={80} value={item.name} onChange={e => change({name:e.target.value})}/>
      <button title={uiText("Отменить")} disabled={!past.length} onClick={() => travel(true)}><Undo2/></button>
      <button title={uiText('Повторить', 'redo')} disabled={!future.length} onClick={() => travel(false)}><Redo2/></button>
      <button aria-pressed={!!preview} onClick={() => show(preview ? undefined : showNow())}><Eye/>{preview ? uiText("К правке") : uiText("Просмотр")}</button>
      <button data-save className="stage-apply" disabled={!enabled || !item.name.trim()}
        onClick={() => void save({...item,name:item.name.trim()})}><Save/>{uiText("Сохранить")}</button>
    </header>
    <div className="stage-workspace" data-preview={!!preview}>
      {!preview && <aside>
        <h3>{uiText("Объекты")}</h3>
        {blocks.map((b,i) => <button key={b.id} className="stage-row" aria-pressed={i === index}
          onClick={() => select(i)}>{i+1} · {b.text || objectNames[b.source]}</button>)}
        <PropSettings item={item} update={change}/>
      </aside>}
      <main>
        {!preview && <div className="stage-tools">
          <button disabled={full} onClick={() => add('text')}><Type/>{uiText("Текст")}</button>
          <button disabled={full} aria-pressed={media} onClick={() => browse(!media)}><Image/>{uiText("Изображение и видео")}</button>
          <button disabled={full} onClick={() => add('rectangle')}><Square/>{uiText("Прямоугольник")}</button>
          <button disabled={full} onClick={() => add('ellipse')}><Circle/>{uiText("Эллипс")}</button>
          <button disabled={full} onClick={() => add('clock')}><Clock/>{uiText("Часы")}</button>
        </div>}
        <div className="stage-canvas-space">
          <div className="stage-canvas-size">
            <div className="prop-show" data-effect={preview ? item.transition : 'cut'} style={{animationDuration:item.duration_ms+'ms'}}>
              <PropCanvas item={item} started={preview}>
                {!preview && <StageHandles layout={item} selected={index} select={select} preview={set}
                  commit={before => { if (before !== item) record(before) }}/>}
              </PropCanvas>
            </div>
            {!preview && !blocks.length && <p>{uiText("Добавьте объект над холстом")}</p>}
          </div>
        </div>
      </main>
      {!preview && <aside>
        {media ? <><h3>{uiText("Медиатека")}</h3><PropMedia choose={f => add(f.kind === 'image' ? 'image' : 'video', f)}/></>
          : current && <>
            <StageInspector key={current.id} block={current} index={index} count={blocks.length}
              patch={patch} reorder={reorder} duplicate={duplicate} remove={remove}/>
            {current.asset_id && <label>{uiText("Масштаб")}<select value={current.fit} onChange={e => patch({fit:e.target.value as PropBlock['fit']})}>
              <option value="contain">{uiText("Вписать")}</option><option value="cover">{uiText("Заполнить")}</option><option value="fill">{uiText("Растянуть")}</option>
            </select></label>}
            {['rectangle','ellipse'].includes(current.source) && <label>{uiText("Заливка")}<input type="color" value={current.color}
              onChange={e => patch({color:e.target.value})}/></label>}
            <label>{uiText("Непрозрачность · ")}{current.opacity}%<input type="range" min={0} max={100} value={current.opacity}
              onChange={e => patch({opacity:+e.target.value})}/></label>
          </>}
      </aside>}
    </div>
    <footer><span>1920 × 1080</span><span role="status">{error || uiText("Сохранение не меняет показ")}</span>
      <span>{uiText("Стрелки — сдвиг · Alt — без привязки")}</span></footer>
  </dialog>
}
