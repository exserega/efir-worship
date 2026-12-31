import { useState, type CSSProperties } from 'react'
import { Check, ListTree, Pencil, X } from 'lucide-react'
import type { Slide } from '../protocol'
import './deck-navigation.css'

type Props = {
  slides: Slide[]
  colors: Map<string, CSSProperties>
  title: string
  enabled: boolean
  hasPresentation: boolean
  onRename: (title: string) => Promise<boolean>
  onJump: (id: string) => void
  filter: string | null
  onFilter: (name: string | null) => void
}

export function DeckNavigation({ slides, colors, title, enabled, hasPresentation, onRename, onJump, filter, onFilter }: Props) {
  const [expanded, setExpanded] = useState(() => localStorage.getItem('efir-deck-sections') === 'true')
  const open = expanded || !!filter
  const [rename, setRename] = useState(false)
  const runs: { slide: Slide; start: number; count: number }[] = []
  slides.forEach((slide, index) => {
    const previous = runs.at(-1)
    if (previous && previous.slide.section === slide.section) previous.count++
    else runs.push({ slide, start: index + 1, count: 1 })
  })
  const sections = [...new Set(runs.map(r => r.slide.section))]
  return <div className="deck-navigation">
    {rename ? <form onSubmit={async e => {
      e.preventDefault()
      const name = String(new FormData(e.currentTarget).get('title')).trim()
      if (enabled && name && await onRename(name)) setRename(false)
    }} onKeyDown={e => { if (e.key === 'Escape') setRename(false) }}>
      <input autoFocus name="title" aria-label="Название презентации" maxLength={100} defaultValue={title} required/>
      <button className="icon-button" type="submit" disabled={!enabled} aria-label="Сохранить название"><Check size={15}/></button>
      <button className="icon-button" type="button" aria-label="Отменить ввод" onClick={() => setRename(false)}><X size={15}/></button>
    </form> : <div className="deck-title">
      <h2 title={title}>{title}</h2>
      {hasPresentation && <button type="button" className="icon-button" disabled={!enabled}
        title="Переименовать презентацию" aria-label="Переименовать презентацию" onClick={() => setRename(true)}>
        <Pencil size={13}/>
      </button>}
    </div>}
    {runs.length > 0 && <button type="button" className="icon-button section-toggle"
      title="Разделы презентации" aria-label="Показать разделы" aria-expanded={open} onClick={() => {
        setExpanded(!open)
        if (open) onFilter(null)
        localStorage.setItem('efir-deck-sections', String(!open))
      }}><ListTree size={16}/></button>}
    {runs.length > 0 && open && <div className="deck-sections">
      <nav aria-label="Разделы презентации" onWheel={event => {
      const nav = event.currentTarget
      if (!event.deltaX && !event.ctrlKey && nav.scrollWidth > nav.clientWidth) nav.scrollLeft += event.deltaY
    }}>
      <button type="button" title="В начало песни, сбросить фильтры" onClick={() => onJump(slides[0].id)}>
        Все <small>{slides.length}</small>
      </button>
      {runs.map(({ slide, start, count }) => {
        const range = count === 1 ? String(start) : start + '–' + (start + count - 1)
        const label = slide.section + (count === 1 ? ', слайд ' : ', слайды ') + range
        return <button key={slide.id} type="button" style={colors.get(slide.id)} aria-label={label}
          title={label + ' · перейти без показа'} onClick={() => onJump(slide.id)}>
          <span>{slide.section}</span><small>№ {range}</small>
        </button>
      })}
    </nav>
    {sections.length > 1 && <select aria-label="Фильтр разделов" title="Показывать только выбранный раздел"
      className="deck-filter" value={filter ?? ''} onChange={e => onFilter(e.target.value || null)}>
      <option value="">Все разделы</option>
      {sections.map(s => <option key={s}>{s}</option>)}
    </select>}
    </div>}
  </div>
}
