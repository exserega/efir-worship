import { uiText } from '../../i18n.ts'
import { useMemo, useRef, useState } from 'react'
import { Eye, Magnet, Redo2, Undo2, WandSparkles } from 'lucide-react'
import type { ScriptureText, Surface, TextBox, VerseTemplate, SongLayout } from '../../protocol'
import { displayVerse, fromLegacy } from '../../display/verseLayout'
import { frameHeight } from '../../display/audienceShape'
import { MediaThumbnail } from '../../media/MediaBackdrop'
import type { MediaCue } from '../../media/types'
import { useVerseFonts, VerseCanvas } from '../../display/VerseCanvas'
import { TextTools } from '../../presentation/editor/TextTools'
import { fieldName, VerseInspector } from './VerseInspector'
import { DesignPanel } from '../../presentation/editor/DesignPanel'
import { ObjectHandles } from '../../presentation/editor/ObjectHandles'
import { SelectionInspector } from '../../presentation/editor/SelectionInspector'
import { boxes, typography } from '../../presentation/editor/songStyles'
import { usePreviewPassage } from './PreviewPassage'
import { VerseThemes } from './VerseThemes'
import { resizeVerse } from './resizeVerse'
import { additionalField, styleFields, useVerseInk, verseFrames } from './verseFrames'
import './studio.css'

type Props = {
  value:VerseTemplate; surface:Surface; verse:ScriptureText; apply:(t:VerseTemplate)=>void
  media?:MediaCue | null
  active:boolean; reset:()=>void; simple?:()=>void
}
type Snapshot = VerseTemplate | undefined

export function VerseStudio({value,surface,verse,media,apply,active,reset,simple}:Props) {
  const layout = useMemo(() => value.composition ?? fromLegacy(value,surface),[value,surface,frameHeight(surface)])
  const template = useMemo(() => ({...value,composition:layout}),[value,layout])
  const {displayed:passage, options:examples} = usePreviewPassage(verse)
  const displayed = useMemo(() => displayVerse(passage),[passage])
  const [indices, select] = useState([0])
  const [mode, setMode] = useState<'effects'|'motion'>()
  const [font, previewFont] = useState<string>()
  const [paint, copy] = useState<ReturnType<typeof typography>>()
  const [target, hover] = useState<number>()
  const [snap, setSnap] = useState(true)
  const [tight, setTight] = useState(true)
  const [preview, show] = useState(false)
  const [zoom, scale] = useState(1)
  const [backdrop, setBackdrop] = useState(media ? 'media' : 'black')
  const [trying, tryTheme] = useState<{name:string;theme:VerseTemplate}>()
  const [history, record] = useState<Snapshot[]>([])
  const [future, redo] = useState<Snapshot[]>([])
  const group = useRef<unknown>(null)
  const index = indices[0] ?? 0
  const box = boxes(layout)[index]
  const fontRevision = useVerseFonts()
  const {canvas,ink} = useVerseInk(template,displayed,fontRevision,tight && !trying && !font && target===undefined)
  const {handles,restore,texts} = useMemo(() => verseFrames(template,displayed,surface,tight,ink),
    [template,displayed,surface,tight,fontRevision,ink])
  const text = texts[index]
  const actual = boxes(handles)[index].size
  const current = active ? value : undefined

  function cancelBrush() { copy(undefined); hover(undefined) }
  function replace(next:Snapshot) {
    const count = next ? (next.composition ?? fromLegacy(next,surface)).additional.length : 0
    select(indices.every(i => i<=count) ? indices : [0])
    setMode(undefined)
    previewFont(undefined)
    cancelBrush()
    if (next) apply(next)
    else reset()
  }
  function update(next:Snapshot, id?:unknown) {
    if (!id || id !== group.current) record(h => [...h.slice(-49),current])
    group.current = id
    redo([])
    if (next) apply(next)
    else replace(undefined)
  }
  function step(forward:boolean) {
    const stack = forward ? future : history
    if (!stack.length) return
    group.current = null
    record(forward ? [...history,current] : history.slice(0,-1))
    redo(forward ? future.slice(0,-1) : [...future,current])
    replace(stack.at(-1))
  }
  function patch(changes:Partial<VerseTemplate>) { update({...template,...changes}) }
  function adjust(next:SongLayout,id?:unknown) {
    update({...template,composition:restore(next)},id)
  }
  function change(changes:Partial<TextBox>,key?:string) {
    update({...template,composition:styleFields(layout,indices,changes)},key && index+'-'+key)
  }
  function add(key:string) {
    show(false)
    const next = additionalField(layout,key)
    patch({composition:next})
    select([layout.additional.length+1])
    setMode(undefined)
    cancelBrush()
  }
  const brush = paint && {style:paint,layout:handles,target,hover,cancel:cancelBrush,apply:(i:number) => {
    patch({composition:styleFields(layout,[i],paint)})
    select([i])
    cancelBrush()
  }}
  const sample = font ? styleFields(layout,indices,{font})
    : paint && target !== undefined ? styleFields(layout,[target],paint) : layout
  const tools = {box,text,change,disabled:false,readOnlyText:true}
  const ratio = layout.width/layout.height
  return <div className="studio-editor verse-studio" onKeyDown={event => {
    if (event.key==='Escape' && (paint || mode || preview || trying)) {
      tryTheme(undefined)
      event.preventDefault()
      cancelBrush()
      setMode(undefined)
      show(false)
    }
    if ((event.target as HTMLElement).closest('input,textarea,select')) return
    if (event.ctrlKey && ['KeyZ','KeyY'].includes(event.code)) {
      event.preventDefault()
      step(event.code==='KeyY' || event.shiftKey)
    }
  }}>
    <div className="vs-main">
      <div className="canvas-toolbar">
        <div className="vs-history">
        <button aria-label={uiText("Отменить правку")} title={uiText("Отменить правку (Ctrl+Z)")} disabled={!history.length}
          onClick={() => step(false)}><Undo2 size={16}/></button>
        <button aria-label={uiText("Повторить правку")} title={uiText("Повторить правку (Ctrl+Y)")} disabled={!future.length}
          onClick={() => step(true)}><Redo2 size={16}/></button>
        </div>
        <TextTools {...tools} previewFont={previewFont} painting={!!paint}
          copy={() => paint ? cancelBrush() : copy(typography(box))}
          motion={mode==='motion'} animate={() => setMode(mode==='motion' ? undefined : 'motion')}/>
        <button className="vs-effects" aria-pressed={mode==='effects'}
          onClick={() => setMode(mode==='effects' ? undefined : 'effects')}><WandSparkles size={15}/>{uiText("Эффекты")}</button>
      </div>
      <div className="vs-line vs-view">
        <strong>{uiText("Пример")}</strong>
        {examples}
        <span>{displayed.reference.split(' · ')[0]}</span>
        <button aria-label={uiText("Привязки")} title={uiText("Привязки к осям и объектам · Alt временно отключает")}
          aria-pressed={snap} onClick={() => setSnap(!snap)}><Magnet size={15}/></button>
        <select aria-label={uiText("Границы выделения")} value={tight ? 'text' : 'area'}
          onChange={e => setTight(e.target.value==='text')}>
          <option value="text">{uiText("По тексту")}</option><option value="area">{uiText("Вся область")}</option>
        </select>
        <button aria-label={uiText("Рамки блоков")} title={uiText("Скрыть или показать рамки")}
          aria-pressed={!preview} onClick={() => show(!preview)}><Eye size={16}/></button>
        <select aria-label={uiText("Масштаб холста")} value={zoom} onChange={e => scale(+e.target.value)}>
          <option value={1}>{uiText("Вписать")}</option><option value={1.5}>150%</option><option value={2}>200%</option>
        </select>
      </div>
      <div className="vs-area">
        <div ref={canvas} className="studio-canvas vs-canvas" data-backdrop={backdrop}
          style={{width:'calc(min(100cqw - 40px, (100cqh - 56px) * '+ratio+') * '+zoom+')',aspectRatio:ratio}}>
          {media && backdrop==='media' && <MediaThumbnail file={media.asset} fit={media.fit ?? 'cover'}/>}
          <VerseCanvas layout={trying?.theme ?? {...template,composition:sample}} verse={displayed} surface={surface}/>
          {!preview && !trying && <ObjectHandles layout={handles} snap={snap}
            controls={{text:displayed.text,brush,indices,
              labels:[uiText("Текст стиха"),...layout.additional.map(b => fieldName(b.text))],
              select:next => select(next.length ? next : [0]),
              change:adjust,fit:()=>setTight(true),
              resize:(frame,rect,edge) => resizeVerse(frame,rect,edge,handles,index,text,displayed,template)}}/>}
        </div>
      </div>
      <div className="vs-help">
        <span>{trying ? uiText("Примерка · ")+trying.name+uiText(" · Нажмите, чтобы выбрать") :
          uiText("Угол меняет кегль · Сторона меняет область текста")}</span>
        <span className="vs-size">{Number(actual.toFixed(1))} px</span>
        <label title={uiText("Меняет только просмотр в редакторе")}>{uiText("Просмотр")}
          <select aria-label={uiText("Фон предпросмотра")} value={backdrop} onChange={e => setBackdrop(e.target.value)}>
            {media && <option value="media">{uiText("Медиа")}</option>}
            <option value="black">{uiText("Чёрный")}</option>
            <option value="checks">{uiText("Прозрачность")}</option>
          </select>
        </label>
        <span>{layout.width} × {layout.height}</span>
      </div>
      <VerseThemes value={template} verse={displayed} surface={surface} preview={tryTheme} apply={next => {
        tryTheme(undefined)
        update(next)
        select([0])
        cancelBrush()
        setMode(undefined)
      }}/>
    </div>
    {mode ? <DesignPanel mode={mode} index={index} box={{...box,text}} disabled={false} change={change}
      close={() => setMode(undefined)}/> : <div className="studio-fields">
      {indices.length>1 ? <SelectionInspector layout={handles} indices={indices} change={adjust}
        clear={() => select([index])}/> :
        <VerseInspector {...{layout,box,index,text,actual,change,add,patch,active,simple,surface}}
          value={template} choose={i => {select([i]); show(false); cancelBrush()}}
          toggle={on => update(on ? template : undefined)}
          remove={() => {
            patch({composition:{...layout,additional:layout.additional.filter((_,i) => i!==index-1)}})
            select([0])
            cancelBrush()
          }}/>}
    </div>}
  </div>
}
