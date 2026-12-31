import type { MediaCue } from '../../media/types'
import { center, initialTheme, presets } from './versePresets'
import { VerseStudio } from './VerseStudio'
import { Monitor, Palette, Presentation, Radio, X } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EditorFonts } from '../../presentation/editor/EditorFonts'
import { surfaceNames, surfaces } from '../../protocol'
import type { ScriptureText, Surface, VerseTemplate, VerseTemplates } from '../../protocol'
import { BlockInspector } from './BlockInspector'
import { separate, type BlockKey } from './blocks'
import { TemplatePreview } from './TemplatePreview'
import './designer.css'

const sample = {reference:'Бытие 1:1', text:'В начале сотворил Бог небо и землю.', translation:'Синодальный перевод'}
const icons = { audience:Monitor, stage:Presentation, obs:Radio }
export interface DesignerProps {
  templates: VerseTemplates
  media?: MediaCue | null
  initial: Surface
  verse?: ScriptureText | null
  enabled: boolean
  save: (templates: VerseTemplates) => Promise<boolean>
  error?: string
}

export function VerseDesigner(props: DesignerProps) {
  const [open, show] = useState(false)
  return <>
    <button className="icon-button verse-design-button" type="button" title="Оформление Писания"
      aria-label="Оформление Писания" onClick={() => show(true)}><Palette size={17}/></button>
    {open && createPortal(<DesignerDialog {...props} close={() => show(false)}/>, document.body)}
  </>
}

function DesignerDialog({ templates, initial, verse, media, enabled, save, error, close }: DesignerProps & {close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [surface, select] = useState(initial)
  const [simple, setSimple] = useState(false)
  const [active, focusBlock] = useState<BlockKey>('text')
  const [original] = useState(templates)
  const [draft, update] = useState(templates)
  const [example] = useState(verse?.text.trim() ? verse : sample)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const changed = JSON.stringify(draft) !== JSON.stringify(original)
  const conflict = JSON.stringify(templates) !== JSON.stringify(original)
  const layout = draft[surface] ?? presets[surface]
  const initialStyle = useMemo(() => initialTheme(surface),[surface])
  const [backdrop] = useState(media?.asset.kind==='audio' ? undefined : media)
  function preset(value: VerseTemplate) {
    update({...draft,[surface]:value})
    focusBlock('text')
  }

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])

  function change(patch: Partial<VerseTemplate>) {
    update({...draft, [surface]: {...layout, ...patch}})
  }

  async function commit() {
    if (saving || !enabled || conflict) return
    setSaving(true)
    const done = await save(draft)
    if (done) close()
    else { setFailed(true); setSaving(false) }
  }

  return <dialog ref={dialog} className="verse-designer" aria-label="Оформление Писания"
    onCancel={e => { e.preventDefault(); if (!saving) close() }}>
    <header>
      <h2>Оформление Писания</h2>
      <div className="vt-group">
        {surfaces.map(key => {
          const Icon = icons[key]
          return <button key={key} type="button" aria-pressed={surface === key} disabled={saving} onClick={() => { select(key); setSimple(false); focusBlock('text') }}>
            <Icon size={15}/>{surfaceNames[key]}
          </button>
        })}
      </div>
      <button type="button" aria-label="Закрыть без сохранения" disabled={saving} onClick={close}><X size={17}/></button>
    </header>
    <div className="vt-body" inert={saving}>
    {!simple ? <EditorFonts><VerseStudio key={surface} surface={surface}
      value={draft[surface] ?? initialStyle} media={backdrop} verse={example} apply={preset} active={!!draft[surface]}
      reset={() => {
        const next = {...draft}
        delete next[surface]
        update(next)
      }}
      simple={layout.composition ? undefined : () => setSimple(true)}/></EditorFonts> : <div className="vt-work">
      <TemplatePreview layout={layout} verse={example} change={change} active={active} select={focusBlock}/>
      <div className="vt-fields" key={surface}>
        <section>
          <button type="button" onClick={() => setSimple(false)}>Редактор слайдов</button>
          <label className="vt-check"><input type="checkbox" checked={!!draft[surface]}
            onChange={event => {
              focusBlock('text')
              if (event.target.checked) change({})
              else {
                const next = {...draft}
                delete next[surface]
                update(next)
              }
            }}/> Свой шаблон · {surfaceNames[surface]}</label>
          <div className="vt-row vt-presets">
            <button type="button" onClick={() => preset(separate({...layout, vertical:'bottom'}, true))}>Адрес сверху</button>
            <button type="button" onClick={() => preset(separate({...layout, vertical:'top'}, false))}>Адрес снизу</button>
            <select aria-label="Другие макеты" value="" onChange={e => {
              const name = e.target.value
              preset(name === 'center' ? center : name === 'obs' ? presets.obs : presets.stage)
            }}>
              <option value="" disabled>Ещё</option>
              <option value="center">По центру</option>
              <option value="obs">Нижняя треть</option>
              <option value="stage">Крупно</option>
            </select>
          </div>
        </section>
        <EditorFonts><BlockInspector layout={layout} change={change} active={active} select={focusBlock}/></EditorFonts>
      </div>
    </div>}
    </div>
    <footer>
      {failed || (conflict && !saving)
        ? <p role="alert">{conflict ? 'Шаблоны изменены в другом окне. Откройте редактор заново.' : error || 'Не удалось сохранить шаблоны.'}</p>
        : <p>{!enabled && !saving ? 'Сохранение недоступно. Проверьте связь.' : !draft[surface]
          ? 'Показан пример. Любая правка включит свой шаблон.' : surface === 'stage'
            ? 'Для обычной сцены и блока «Текущий слайд». Пение и таймер сохраняют свой макет.'
            : 'Изменения применятся при следующем показе стиха.'}</p>}
      <button type="button" disabled={saving} onClick={close}>Отмена</button>
      <button type="button" className="vt-save" disabled={!changed || !enabled || saving || conflict}
        onClick={commit}>Сохранить</button>
    </footer>
  </dialog>
}
