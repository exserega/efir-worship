import { uiText } from '../../i18n.ts'
import { kindNames, type Kind, type Slide, type Material } from '../../protocol'
import { ThemeControl } from '../SlideAppearance'

export function SlideMetadata({ material, sections, saving, update, section }: {
  material: Slide
  sections: string[]
  saving: boolean
  update: (patch: Partial<Material>, group?: string) => void
  section: (name: string) => void
}) {
  const style = material.style
  return <div className="slide-metadata">
    <label>{uiText("Название")}<input disabled={saving} value={material.title} maxLength={100} placeholder={uiText("Из первой строки")}
      onChange={(event) => update({ title: event.target.value }, 'title')} /></label>
    <label>{uiText("Подпись")}<input disabled={saving} value={material.reference} maxLength={120} placeholder={uiText("Например, Куплет 1")}
      onChange={(event) => update({ reference: event.target.value }, 'reference')} /></label>
    <div className="editor-grid">
      <label>{uiText("Раздел")}<input disabled={saving} list="slide-sections" required maxLength={100} value={material.section}
        onChange={(event) => section(event.target.value)} /></label>
      <datalist id="slide-sections">{sections.map((section) => <option key={section} value={section} />)}</datalist>
      <label>{uiText("Тип")}<select disabled={saving || Boolean(style?.composition)} value={material.kind} onChange={(event) => update({ kind: event.target.value as Kind })}>
        {Object.entries(kindNames).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
    </div>
    {style?.composition && material.kind !== 'song' && <fieldset disabled={saving} className="slide-appearance">
      <ThemeControl style={style} choose={theme => update({ style: { ...style, theme } })}/>
    </fieldset>}
  </div>
}
