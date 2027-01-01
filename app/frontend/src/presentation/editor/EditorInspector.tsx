import { uiText } from '../../i18n.ts'
import { Paintbrush, SlidersHorizontal, Trash2 } from 'lucide-react'
import type { ReactNode, RefObject } from 'react'
import type { Material, Slide, TextBox } from '../../protocol'
import { defaultStyle, SlideAppearance } from '../SlideAppearance'
import { ObjectInspector } from './ObjectInspector'
import { EmptySelection, ObjectList } from './ObjectList'
import { SlideMetadata } from './SlideMetadata'
import { editObject, type BoxPatch } from './songObjects'

interface Props {
  // Панель открыта кнопкой «Расположение». Иначе показываем свойства слайда.
  arranging: boolean
  material: Material
  selected: Slide
  number: number
  sections: string[]
  saving: boolean
  objects: (TextBox & { text: string })[]
  indices: number[]
  field: RefObject<HTMLTextAreaElement | null>
  update: (patch: Partial<Material>, group?: string | object) => void
  changeObject: (patch: BoxPatch, group?: string) => void
  select: (indices: number[]) => void
  choose: (index: number, extend: boolean) => void
  add: () => void
  section: (name: string) => void
  transfer: () => void
  previewFont: (font?: string) => void
  allFonts?: (font: string) => void
  write: () => void
  backdrop: ReactNode
}

export function EditorInspector({ arranging, material, selected, number, sections, saving, objects, indices, field, update, changeObject,
  select, choose, add, section, transfer, previewFont, allFonts, write, backdrop }: Props) {
  const layout = material.style?.composition
  const index = indices[0] ?? 0
  const multiple = indices.length > 1
  const song = material.kind === 'song'
  return <section className="studio-inspector" aria-label={uiText("Свойства слайда")}>
    <div className="studio-pane-heading"><h3><SlidersHorizontal size={15}/>{arranging ? layout ? uiText("Расположение") : uiText("Текст") : uiText("Слайд")}</h3><span>{uiText("Слайд ")}{number}</span></div>
    <div className="studio-fields">
      {layout && !indices.length && arranging && <EmptySelection add={add} disabled={saving || layout.additional.length >= 20}/>}
      {layout ? <fieldset className="block-settings" hidden={!indices.length} disabled={!indices.length || multiple || saving}>
        <ObjectInspector layout={layout} autoHeight={song} key={selected.id + '-' + index} field={field} index={index} box={objects[index]} text={objects[index].text}
          change={changeObject} disabled={saving || multiple}/>
        {index > 0 && <button type="button" className="button" disabled={saving} onClick={() => {
          const additional = layout.additional.filter((_, i) => i !== index - 1)
          update({ style: { ...material.style!, composition: { ...layout, additional } } })
          select([index - 1])
        }}><Trash2 size={14}/>{uiText("Удалить блок")}</button>}
      </fieldset> : <label>{uiText("Текст на экране")}<textarea ref={field} autoFocus disabled={saving} value={material.text} rows={6} required maxLength={1600}
        onChange={event => update({ text: event.target.value }, 'text')}/></label>}
      <SlideMetadata material={selected} sections={sections} update={update} saving={saving} section={section}/>
      {backdrop}
      {!arranging && layout && <ObjectList objects={objects} indices={indices} saving={saving} choose={choose}
        toggle={i => update(editObject(material, i, { hidden: objects[i].hidden ? undefined : true }))}/>}
      {!arranging && layout && song && <button type="button" className="button" disabled={saving} onClick={transfer}>
        <Paintbrush size={16}/>{uiText("Перенести оформление…")}</button>}
      {!layout && <SlideAppearance sample={material.text} previewFont={previewFont} song={song} allFonts={allFonts}
        disabled={saving} style={material.style ?? defaultStyle} onChange={(style, group) => {
          update({ style }, group)
          if (style.composition) write()
        }}/>}
    </div>
  </section>
}
