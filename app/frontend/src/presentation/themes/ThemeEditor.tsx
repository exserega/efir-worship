import { uiText } from '../../i18n.ts'
import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, CopyPlus, GalleryHorizontalEnd, Image, Layers, MonitorPlay, MoreHorizontal, Pause, Play, Plus, Redo2, Save, SwatchBook, Trash2, Undo2 } from 'lucide-react'
import type { SceneObject, Slide, SongLayout } from '../../protocol'
import type { MediaAsset } from '../../media/types'
import { EditorCanvas } from '../EditorCanvas'
import { defaultStyle } from '../SlideAppearance'
import type { Presets, Theme, ThemeLayout } from '../slideTools'
import { CanvasTools } from '../editor/CanvasTools'
import { DesignPanel } from '../editor/DesignPanel'
import { EditorFonts } from '../editor/EditorFonts'
import { LeaveDialog } from '../editor/LeaveDialog'
import { Rehearsal } from '../editor/Rehearsal'
import { SelectionInspector } from '../editor/SelectionInspector'
import { ToolMenu } from '../editor/ToolMenu'
import { songOf } from '../editor/songEdit'
import { editObject, type BoxPatch } from '../editor/songObjects'
import { useStyleBrush } from '../editor/useStyleBrush'
import { structure, suitable } from './layouts'
import { freeName, nameTaken, saveTheme } from './library'
import { RemoveTheme } from './RemoveTheme'
import { example, frames, fromSlide, labelOf, placed, reshape, sceneSlide, spreadStyle, start, withFrames } from './sceneDraft'
import { LayerTools, ShapeTools } from './ShapeTools'
import { ThemeLayouts, type Trial } from './ThemeLayouts'
import { BackdropPanel, LayersPanel, LooksPanel, ShapesPanel, type LayerCommands } from './ThemePanels'
import { ThemePlace } from './ThemePlace'
import { useFootage } from './useFootage'
import { useThemeDraft } from './useThemeDraft'
import { dressLayout, lettering, type Look } from './worship'
import './theme-studio.css'

interface Props {
  slide:Slide; slides:Slide[]; presets:Presets; store:(p:Presets)=>boolean
  back:(saved?:string)=>void; theme?:Theme; media?:MediaAsset; fonts:number
}
const rail = [['layouts',uiText("Макеты"),GalleryHorizontalEnd],['styles',uiText("Стили"),SwatchBook],['insert',uiText("Вставка"),Plus],
  ['layers',uiText("Слои"),Layers],['backdrop',uiText("Фон"),Image]] as const
type Panel = typeof rail[number][0] | 'effects' | 'motion' | 'place' | 'closed'
const maxShapes = 32

export function ThemeEditor(props:Props) {
  return <EditorFonts slides={props.slides}><Studio {...props}/></EditorFonts>
}

function Studio({ slide,slides,presets,store,back,theme,media,fonts }:Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLInputElement>(null)
  const entry = useRef<(index:number) => void>(null)
  const own = !!theme && presets.theme.includes(theme)
  const [saved,keep] = useState(() => ({ key:own ? theme!.name : undefined as string | undefined,
    name:own ? theme!.name : freeName(presets,theme ? theme.name+uiText(" · копия") : uiText("Новая тема")), folder:theme?.folder ?? '' }))
  const [name,rename] = useState(saved.name)
  const [folder,group] = useState(saved.folder)
  const history = useThemeDraft(() => start(theme,slide,slides))
  const { draft:{ items,active,indices,words },record,select } = history
  const [written,mark] = useState(items)
  const [source,pick] = useState(slide)
  const [panel,open] = useState<Panel>('layouts')
  const [notice,tell] = useState<{ error?: string; status?: string }>({})
  const [asking,ask] = useState<'leave' | 'delete'>()
  const [rehearsing,rehearse] = useState(false)
  const item = items[active]
  const footage = useFootage(media,item.media)

  const reference = useMemo(() => example(item,slides,source,words[source.id]),[item,slides,source,words])
  const current = useMemo(() => sceneSlide(item,reference),[item,reference,fonts])
  const layout = current.style?.composition
  const shapes = item.style.scene?.objects ?? []
  const all = layout && frames(layout,shapes)
  const texts = layout ? layout.additional.length+1 : 0
  const blocks = layout ? [layout.primary,...layout.additional,...shapes] : []
  const index = indices.length === 1 && blocks[indices[0]] ? indices[0] : -1
  const shape:SceneObject | undefined = shapes[index-texts]
  const text = shape ? shape.caption : index > 0 ? layout!.additional[index-1].text : current.text
  const full = shapes.length >= maxShapes
  const autoHeight = index >= 0 && (shape ? !!shape.sizing : item.kind === 'song' || !!blocks[index].sizing)

  const trials = useTrials(slides,slide,useDeferredValue(items),fonts)
  const samples = useMemo(() => items.map(m => sceneSlide(m,example(m,slides,source))),[items,slides,source,fonts])
  const target = useMemo(() => fromSlide(source),[source])
  const same = items.findIndex(m => structure(m) === structure(target))
  const conflict = nameTaken(presets,name,saved.key)
  const dirty = items !== written || name.trim() !== saved.name || folder.trim() !== saved.folder
  const fresh = !saved.key

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    if (fresh) title.current?.select()
    return () => node.close()
  },[])

  function replace(next:ThemeLayout, key?:string | object, selection=indices) {
    tell({})
    record({ items:items.map((m,i) => i === active ? next : m),indices:selection },key)
  }
  function arrange(objects:SceneObject[], selection:number[], key?:string) {
    replace({ ...item,style:{ ...item.style,scene:{ objects } } },key,selection)
  }
  function apply(next:SongLayout, key?:string | object) {
    if (all) replace(withFrames(item,all,next),key)
  }
  const painter = useStyleBrush(all ? { ...current,style:{ ...current.style!,composition:all } } : current,
    patch => apply(patch.style!.composition!),i => select([i]))
  function speak(value:string, at:number) {
    if (at >= texts) {
      const next = reshape(shapes[at-texts],{ caption:value },layout!.width)
      return arrange(shapes.map((s,i) => i === at-texts ? next : s),indices,'text'+at)
    }
    record({ words:{ ...words,[source.id]:{ ...words[source.id],[at]:value } } },'text'+source.id+at)
  }
  function change(patch:BoxPatch & Partial<SceneObject>, key?:string) {
    if (!layout || index < 0) return
    if (patch.text !== undefined) return speak(patch.text,index)
    const [field,value] = Object.entries(patch)[0]
    const step = key || field === 'color' || typeof value === 'number' ? index+(key ?? field) : undefined
    if (shape) arrange(shapes.map(s => s === shape ? reshape(s,patch,layout.width) : s),indices,step)
    else apply(frames(editObject(current,index,patch).style!.composition!,shapes),step)
  }
  function insert(kind:SceneObject['kind']) {
    if (!layout || full) return
    arrange([...shapes,placed(kind,layout)],[blocks.length])
    if (kind === 'caption') entry.current?.(blocks.length)
  }
  const chosen = indices.filter(i => i >= texts).map(i => shapes[i-texts]).filter(Boolean)
  const commands:LayerCommands = {
    select:(i,extend) => { painter.cancel(); select(extend ? indices.includes(i) ? indices.filter(n => n !== i) : [...indices,i] : [i]) },
    toggle:i => arrange(shapes.map((s,j) => j === i-texts ? { ...s,hidden:!s.hidden } : s),indices),
    move(step) {
      if (!shape) return
      const list = shapes.filter(s => s !== shape)
      list.splice(index-texts+step,0,shape)
      arrange(list,[index+step])
    },
    copy() {
      if (!chosen.length || shapes.length+chosen.length > maxShapes) return
      arrange([...shapes,...chosen.map(s => ({ ...s,x:s.x+24,y:s.y+24 }))],chosen.map((_,i) => blocks.length+i))
    },
    remove() {
      if (chosen.length) arrange(shapes.filter(s => !chosen.includes(s)),[])
    },
  }
  function dress(look:Look, single:boolean) {
    if (!layout) return
    if (single && index >= 0) {
      const style = lettering(look)
      return change({ ...style,size:Math.round(style.size!*Math.min(layout.width/1920,layout.height/930)),
        line_accent:shape ? undefined : style.line_accent },'look'+look.name)
    }
    replace({ ...item,style:dressLayout(current,look,shapes) })
  }
  function tool(next:'effects' | 'motion') {
    painter.cancel()
    open(panel === next ? 'layouts' : next)
  }
  function choose(next:Slide) {
    painter.cancel()
    pick(next)
    const match = suitable(items,next)
    select([0],match ? items.indexOf(match) : active)
  }
  function commit(copy=false) {
    const value = copy ? freeName(presets,name.trim()+uiText(" · копия")) : name.trim()
    if (!value || !copy && conflict) {
      tell({ error: value ? uiText("Это название уже занято. Введите другое.") : uiText("Введите название темы.") })
      title.current?.focus()
      return false
    }
    const next:Theme = { name:value,folder:folder.trim(),...items[0],variants:items.slice(1) }
    if (!store(saveTheme(presets,next,copy ? undefined : saved.key))) {
      tell({ error: uiText("Не удалось сохранить тему. Черновик открыт, повторите сохранение.") })
      return false
    }
    keep({ key:value,name:value,folder:next.folder! })
    rename(value)
    mark(items)
    tell({ status: copy ? uiText("Копия сохранена") : uiText("Тема сохранена") })
    return true
  }
  const leave = () => dirty ? ask('leave') : back(saved.key)
  function keyboard(e:KeyboardEvent) {
    if (asking || rehearsing || e.nativeEvent.isComposing) return
    const command = (e.ctrlKey || e.metaKey) && !e.altKey
    if (command && e.code === 'KeyS') { e.preventDefault(); commit(); return }
    const node = e.target as HTMLElement
    const typing = node.matches('.canvas-entry,textarea,input:not([type=range],[type=checkbox])')
    if (command && ['KeyZ','KeyY'].includes(e.code) && (!typing || node.matches('.canvas-entry'))) {
      e.preventDefault()
      history.travel(e.shiftKey || e.code === 'KeyY')
    }
    if (typing || node.matches('select')) return
    if (command && e.code === 'KeyD') { e.preventDefault(); commands.copy() }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); commands.remove() }
  }

  const alert = notice.error || (conflict ? uiText("Это название уже занято. Введите другое.") : '')
  const motionTarget = shape ? 'art'+(index-texts) : String(index)
  const preview = painter.preview?.style?.composition
  const shown = preview && all ? sceneSlide(withFrames(item,all,preview),reference) : current
  const place = () => {
    open('place')
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLInputElement>('.metric input[aria-label="X"]')?.focus())
  }
  const box = index >= 0 ? { ...blocks[index],text } : undefined
  const tools = all && <>
    {shape && shape.kind !== 'caption' ? <ShapeTools key={index} shape={shape} change={change} arrange={place}/> :
      <CanvasTools group={indices.length > 1 && <SelectionInspector indices={indices} layout={all} clear={() => select([indices[0]])} change={next => apply(next)}/>}
        text={box && { key:active+'-'+index,previewFont:() => {},box,readOnlyText:true,painting:!!painter.brush,copy:() => painter.toggle(index),
          text,change,disabled:false }}
        mode={panel === 'effects' || panel === 'motion' ? panel : undefined} animated={!!box?.entrance} tool={tool} arrange={place} canSplit={false}
        add={() => insert('caption')} addLabel={uiText("Надпись")} canAdd={!full}/>}
    {shape && <LayerTools first={index === texts} last={index === blocks.length-1} full={full} commands={commands}/>}
  </>
  const ready = trials.flatMap(t => t.dressed ?? [])

  return <dialog ref={dialog} aria-labelledby="theme-title" className="editor studio-editor theme-studio"
    onKeyDown={e => { e.stopPropagation(); keyboard(e) }} onCancel={e => {
      // Esc вложенного окна закрывает только это окно.
      if (e.target !== e.currentTarget) return
      e.preventDefault()
      if (painter.brush) painter.cancel()
      else if (['effects','motion','place'].includes(panel)) open('layouts')
      else if (indices.length) select([])
      else leave()
    }}>
    <form noValidate onSubmit={e => { e.preventDefault(); commit() }}>
      <header className="studio-top">
        <button className="button" type="button" onClick={leave}><ArrowLeft size={16}/>{uiText("Темы")}</button>
        <div className="studio-title"><h2 id="theme-title">{uiText("Редактор тем")}</h2>
          <input ref={title} aria-label={uiText("Название")} placeholder={uiText("Название темы")} maxLength={100} value={name} aria-invalid={conflict}
            onChange={e => { rename(e.target.value); tell({}) }}/>
          <input aria-label={uiText("Папка")} title={uiText("Папка в списке тем")} list="theme-folders" placeholder={uiText("Папка · Мои темы")} maxLength={42}
            value={folder} onChange={e => group(e.target.value)}/>
          <datalist id="theme-folders">{[...new Set(presets.theme.flatMap(t => t.folder || []))].map(n => <option key={n} value={n}/>)}</datalist>
        </div>
        <div className="studio-history">
          <button className="icon-button" type="button" aria-label={uiText("Отменить")} title={uiText("Отменить (Ctrl+Z)")} disabled={!history.canUndo} onClick={() => history.travel(false)}><Undo2 size={16}/></button>
          <button className="icon-button" type="button" aria-label={uiText('Повторить', 'redo')} title={uiText("Повторить (Ctrl+Y)")} disabled={!history.canRedo} onClick={() => history.travel(true)}><Redo2 size={16}/></button>
          {!fresh && <ToolMenu label={uiText("Действия с темой")} icon={<MoreHorizontal size={17}/>}>
            <button type="button" onClick={() => commit(true)}><CopyPlus size={15}/>{uiText("Сохранить копией")}</button>
            <button type="button" onClick={() => ask('delete')}><Trash2 size={15}/>{uiText("Удалить тему…")}</button>
          </ToolMenu>}
          <span className="studio-save-status" role="status">{dirty ? uiText("Есть правки") : notice.status}</span>
        </div>
        <button className="button primary" disabled={!dirty && !fresh}><Save size={15}/>{uiText("Сохранить")}</button>
      </header>
      {alert && <p className="studio-notice" role="alert">{alert}</p>}
      <div className="studio-layout" data-panel={panel === 'place' ? 'text' : panel}>
        <nav className="editor-rail" aria-label={uiText("Инструменты темы")}>
          {rail.map(([id,label,Icon]) => <button key={id} type="button" aria-pressed={panel === id}
            onClick={() => open(panel === id ? 'closed' : id)}><Icon size={22} strokeWidth={1.65}/>{label}</button>)}
        </nav>
        {panel === 'styles' && <LooksPanel single={!!box && (!shape || shape.kind === 'caption')} apply={dress} close={() => open('layouts')}/>}
        {panel === 'insert' && <ShapesPanel full={full || !layout} insert={insert} close={() => open('layouts')}/>}
        {panel === 'layers' && <LayersPanel blocks={blocks} texts={texts} indices={indices} full={full} commands={commands} close={() => open('layouts')}/>}
        {panel === 'backdrop' && <BackdropPanel theme={item.style.theme} footage={footage} saved={item.media} close={() => open('layouts')}
          choose={value => replace({ ...item,style:{ ...(item.style ?? defaultStyle),theme:value } })}
          save={id => record({ items:items.map(m => ({ ...m,media:id })) })}/>}
        {(panel === 'effects' || panel === 'motion') && box && (!shape || shape.kind === 'caption') && <DesignPanel key={active+':'+index} mode={panel}
          box={box} index={index} target={motionTarget} change={change} disabled={false} close={() => open('layouts')}/>}
        {panel === 'place' && all && <ThemePlace layout={all} index={index} text={text} shape={shape} autoHeight={autoHeight} change={change}/>}
        <ThemeLayouts strip={panel !== 'layouts'} items={items} samples={samples} active={active} trials={trials} source={source} matched={same >= 0}
          choose={i => { painter.cancel(); select([0],i) }} pick={choose}
          remove={i => record({ items:items.filter((_,j) => j !== i),active:0,indices:[0] })} spread={() => record({ items:spreadStyle(items,active) })}
          adopt={source.kind === 'scripture' ? undefined : () => record({ indices:[0],active:same < 0 ? items.length : same,
            items:same < 0 ? [...items,{ ...target,media:item.media }] : items.map((m,i) => i === same ? { ...target,media:m.media } : m) })}/>
        {all ? <EditorCanvas material={shown} frames={frames(shown.style!.composition!,shapes)} backdrop={footage.picture}
          hint={uiText("Двойной щелчок · свои слова для примерки　 Alt · без привязки")} startEntry={entry} tools={tools} range={() => {}} remember={() => {}} disabled={false}
          clear={() => { painter.cancel(); select([]) }} changeText={(value,at) => { if (typeof at === 'number') speak(value,at) }}
          controls={{ indices,brush:painter.brush,text:current.text,labels:blocks.map(labelOf),autoHeight,fixedSize:!!shape && shape.kind !== 'caption',
            select:next => { painter.cancel(); select(next) },fit:() => change({ sizing:'auto' }),change:apply }}
          extras={<div className="stage-tools">
            {footage.file?.kind === 'video' && <button type="button" className="button" aria-label={footage.playing ? uiText("Остановить фон") : uiText("Запустить фон")} onClick={footage.toggle}>
              {footage.playing ? <Pause size={16}/> : <Play size={16}/>}<span>{uiText("Фон")}</span></button>}
            <button type="button" className="button" aria-label={uiText("Прогон")} disabled={!ready.length} title={uiText("Пролистать слайды с этой темой на весь экран. В зал ничего не выводится")}
              onClick={() => rehearse(true)}><MonitorPlay size={16}/><span>{uiText("Прогон")}</span></button></div>}/>
          : <section className="studio-stage theme-plain"><p>{uiText("Для Писания используйте редактор шаблонов стиха.")}</p></section>}
      </div>
    </form>
    {rehearsing && <Rehearsal slides={ready} start={source.id} halls={new Map(ready.map(s => [s.id,{ file:footage.file }]))} close={() => rehearse(false)}/>}
    {asking === 'leave' && <LeaveDialog conflict={false} title={name.trim() || uiText("Новая тема")} count={0} busy={false} enabled error={alert}
      note={uiText("Тема хранится на этом пульте. Слайды и кадр в зале не изменятся.")} resume={() => ask(undefined)} discard={() => back(saved.key)}
      save={() => { if (commit()) back(name.trim()) }}/>}
    {asking === 'delete' && <RemoveTheme name={saved.name} cancel={() => ask(undefined)} remove={() => {
      if (store(saveTheme(presets,undefined,saved.key))) back()
      else { ask(undefined); tell({ error: uiText("Не удалось удалить тему. Повторите.") }) }
    }}/>}
  </dialog>
}

// Примеряем тему на всей песне и на одном слайде каждого другого строения.
function useTrials(slides:Slide[], selected:Slide, items:ThemeLayout[], fonts:number):Trial[] {
  const list = useMemo(() => {
    const song = new Set(songOf(slides,selected).slice(0,40))
    const known = new Set([...song].map(s => structure(fromSlide(s))))
    return slides.filter(s => {
      if (s.kind === 'scripture') return s === selected
      const key = structure(fromSlide(s))
      return song.has(s) || !known.has(key) && !!known.add(key)
    })
  },[slides,selected])
  return useMemo(() => list.map(slide => {
    const match = suitable(items,slide)
    return { slide,number:slides.indexOf(slide)+1,
      dressed:match?.style.composition ? sceneSlide(match,example({ ...match,kind:slide.kind },[],slide)) : undefined }
  }),[list,items,slides,fonts])
}
