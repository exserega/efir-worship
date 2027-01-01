import { uiText } from '../../i18n.ts'
import { useRef } from 'react'
import { BookOpen, Eye, EyeOff, Type } from 'lucide-react'
import type { VerseTemplate } from '../../protocol'
import { separate, updateBlock, type BlockKey } from './blocks'
import { NumberField, TemplateFields } from './TemplateFields'

interface Props {
  layout: VerseTemplate
  change: (patch: Partial<VerseTemplate>) => void
  active: BlockKey
  select: (key: BlockKey) => void
}

export function BlockInspector({layout, change, active, select}: Props) {
  const box = layout.reference_box
  const visible = layout.reference !== 'hidden'
  const address = active === 'reference' && visible
  const previous = useRef<'above' | 'below'>('above')
  const title = visible ? uiText("Скрыть адрес") : uiText("Показать адрес")
  function editAddress() {
    if (!visible) change({reference:previous.current})
    select('reference')
  }

  return <>
    <section className="vt-layers">
      <div className="vt-row">
        <div className="vt-group">
          <button type="button" aria-pressed={!address} onClick={() => select('text')}>
            <Type size={15}/>{uiText(" Стих")}
          </button>
          <button type="button" aria-pressed={address} onClick={editAddress}>
            <BookOpen size={15}/>{uiText(" Адрес")}
          </button>
        </div>
        <button type="button" title={title} aria-label={title} onClick={() => {
          if (layout.reference === 'hidden') change({reference:previous.current})
          else {
            previous.current = layout.reference
            change({reference:'hidden'})
            select('text')
          }
        }}>{visible ? <Eye size={16}/> : <EyeOff size={16}/>}</button>
      </div>
      {visible && <div className="vt-row vt-arrange">
        <label>{uiText("Адрес")}<select aria-label={uiText("Положение адреса")} value={box ? 'free' : layout.reference}
          onChange={e => {
            const value = e.target.value
            if (value === 'free') {
              change(separate(layout))
              select('reference')
            }
            else {
              change({reference_box:undefined, reference:value === 'above' ? 'above' : 'below'})
              select('text')
            }
          }}>
          <option value="free">{uiText("Отдельный блок")}</option>
          <option value="above">{uiText("Вместе · над стихом")}</option>
          <option value="below">{uiText("Вместе · под стихом")}</option>
        </select></label>
        <label className="vt-check"><input type="checkbox" checked={layout.show_translation}
          onChange={e => change({show_translation:e.target.checked})}/>{uiText(" Перевод")}</label>
      </div>}
    </section>
    {address && !box ? <section>
      <div className="vt-row">
        <NumberField label={uiText("Размер адреса")} value={layout.reference_size} min={14} max={112}
          set={size => change({reference_size:size})}/>
        <label>{uiText("Цвет")}<input type="color" aria-label={uiText("Цвет адреса")} value={layout.reference_color}
          onChange={e => change({reference_color:e.target.value})}/></label>
      </div>
      <div className="vt-row">
        <button type="button" onClick={() => change(separate(layout))}>{uiText("Отделить адрес от стиха")}</button>
      </div>
    </section> : <TemplateFields key={address ? 'address' : 'text'} address={address} layout={address && box ? box : layout}
      change={patch => change(updateBlock(layout, address ? 'reference' : 'text', patch))}/>}

  </>
}
