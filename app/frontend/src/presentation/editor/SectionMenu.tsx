import { countLabel, uiText } from '../../i18n.ts'
import { Check, ChevronDown } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import type { Slide } from '../../protocol'
import { sectionColors } from '../sectionColors'
import { groupAt, songOf } from './songEdit'

const usual = [uiText("Куплет 1"), uiText("Куплет 2"), uiText("Куплет 3"), uiText("Припев"), uiText("Предприпев"), uiText("Бридж"), uiText("Проигрыш"), uiText("Вступление"), uiText("Концовка")]

interface Props {
  slides: Slide[]
  at: number
  marked?: Set<string>
  whole?: boolean
  disabled: boolean
  label?: string
  choose: (ids: Set<string>, name: string) => void
}

export function SectionMenu({ slides, at, marked, whole = false, disabled, label, choose }: Props) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const [open, show] = useState(false)
  const slide = slides[at]
  return <>
    <button ref={trigger} type="button" className="section-button" popoverTarget={id} disabled={disabled}
      aria-label={label ?? uiText("Раздел слайда ") + (at + 1) + ' · ' + slide.section} title={uiText("Сменить раздел")}>
      <span>{label ?? slide.section}</span><ChevronDown size={13}/>
    </button>
    <div ref={menu} id={id} popover="auto" className="format-menu section-menu" onKeyDown={e => { if (e.key !== 'Escape') e.stopPropagation() }}
      onToggle={event => {
        show(event.newState === 'open')
        if (event.newState !== 'open') return
        const popup = event.currentTarget
        requestAnimationFrame(() => {
          const r = trigger.current!.getBoundingClientRect()
          popup.style.left = Math.max(6, Math.min(innerWidth - popup.offsetWidth - 6, r.left)) + 'px'
          popup.style.top = (r.bottom + popup.offsetHeight + 8 < innerHeight ? r.bottom + 5 : Math.max(4, r.top - popup.offsetHeight - 5)) + 'px'
        })
      }}>
      {open && <Choices slides={slides} at={at} marked={marked} whole={whole} choose={(ids, name) => {
        menu.current?.hidePopover()
        choose(ids, name)
      }}/>}
    </div>
  </>
}

function Choices({ slides, at, marked, whole, choose }: Pick<Props, 'slides' | 'at' | 'marked' | 'choose'> & { whole: boolean }) {
  const slide = slides[at]
  const group = useMemo(() => groupAt(slides, at), [slides, at])
  const colors = useMemo(() => sectionColors(slides), [slides])
  const several = marked && marked.size > 1 ? marked : undefined
  const [all, setAll] = useState(whole && group.length > 1)
  const [own, write] = useState('')
  const present = [...new Map(songOf(slides, slide).map(s => [s.section, s])).values()]
  const other = usual.filter(name => !present.some(s => s.section.toLowerCase() === name.toLowerCase()))
  const pick = (name: string) => choose(several ?? new Set(all ? group.map(s => s.id) : [slide.id]), name)
  return <>
    {several ? <strong>{uiText("Раздел для ")}{countLabel(several.size, uiText('слайдов', 'one'), uiText('слайдов'))}</strong> : group.length > 1 ? <div className="scope-switch" role="group" aria-label={uiText("Что изменить")}>
      <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>{uiText("Слайд ")}{at + 1}</button>
      <button type="button" aria-pressed={all} onClick={() => setAll(true)}>{uiText("Вся группа · ")}{group.length}</button>
    </div> : <strong>{uiText("Раздел слайда ")}{at + 1}</strong>}
    <div className="section-choices">
      {present.map(s => <button type="button" key={s.section} aria-pressed={!several && s.section === slide.section} onClick={() => pick(s.section)}>
        <i style={{ ...colors.get(s.id), background: 'var(--section-color)' }}/>{s.section}{!several && s.section === slide.section && <Check size={14}/>}
      </button>)}
      {other.length > 0 && <small>{uiText("Другие")}</small>}
      {other.map(name => <button type="button" key={name} onClick={() => pick(name)}><i/>{name}</button>)}
    </div>
    <div className="section-own">
      <input aria-label={uiText("Своё название раздела")} placeholder={uiText("Своё название")} maxLength={100} value={own} onChange={e => write(e.target.value)}
        onKeyDown={e => {
          if (e.key !== 'Enter') return
          e.preventDefault()
          if (own.trim()) pick(own)
        }}/>
      <button type="button" className="button" disabled={!own.trim()} onClick={() => pick(own)}>{uiText("Готово")}</button>
    </div>
  </>
}
