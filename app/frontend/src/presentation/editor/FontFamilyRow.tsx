import { uiText } from '../../i18n.ts'
import { Check, ChevronDown, ChevronRight } from 'lucide-react'
import { useId, useState } from 'react'
import { fontFamily, fontLabel } from '../../display/fonts'
import { lacksKazakh } from '../../display/kazakh'
import { useEditorFonts } from './EditorFonts'
import type { Family } from './fontFamilies'
import './font-families.css'

interface Props {
  row: Family
  selected: string
  sample: string
  preview: (name?: string) => void
  choose: (name: string) => void
}

export function FontFamilyRow({ row, selected, sample, preview, choose }: Props) {
  const { faces } = useEditorFonts()
  const id = useId()
  const [open, setOpen] = useState(row.expanded)
  const { primary, names, label } = row
  const multiple = names.length > 1 || row.expanded
  const current = faces.get(primary)
  const text = sample.trim().split('\n')[0].slice(0, 48) || uiText("Свет · Қала")

  const compact = text.length <= 18 ? text : text.slice(0, 19).replace(/\s+\S*$/, '') || text

  function choice(name: string) {
    return {
      'aria-pressed': selected === name,
      title: fontLabel(name) || label,
      onMouseEnter: () => preview(name),
      onMouseLeave: () => preview(),
      onFocus: () => preview(name),
      onBlur: () => preview(),
      onClick: () => choose(name),
    }
  }

  const main = <button type="button" {...choice(primary)} aria-label={label}>
    <span>{label}{multiple && <small> · {current?.style}</small>}{lacksKazakh(primary) && <small>{uiText(" · без казахских букв")}</small>}</span>
    <span style={{ fontFamily: primary ? fontFamily(primary) : undefined }}>{text}</span>
    {selected === primary && <Check size={14}/>}
  </button>
  if (!multiple) return main
  return <div className="font-family" data-expanded={open}>
    <div className="font-family-head">
      {main}
      <button className="font-disclosure" type="button" aria-label={uiText("Начертания ") + label}
        aria-expanded={open} aria-controls={id} title={uiText("Начертания")}
        onClick={() => { preview(); setOpen(!open) }}>
        {names.length}
        {open ? <ChevronDown size={15}/> : <ChevronRight size={15}/>}
      </button>
    </div>
    <div className="font-variants" id={id} hidden={!open}>
      {open && names.map(name => {
        const face = faces.get(name)!
        return <button key={name} type="button" {...choice(name)} aria-label={fontLabel(name)}>
          <span>{face.style || fontLabel(name)}</span>
          <span style={{ fontFamily: fontFamily(name) }}>{compact}</span>
          {selected === name && <Check size={14}/>}
        </button>
      })}
    </div>
  </div>
}
