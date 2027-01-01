import { uiText } from '../../i18n.ts'
import { GalleryVerticalEnd, GripVertical, Link2, Scissors, Plus } from 'lucide-react'
import { memo, useEffect, useRef, useState, type MouseEvent } from 'react'
import type { Material, Slide } from '../../protocol'
import { SlideContent } from '../../display/SlideContent'
import { useTileReorder, type PlaceTile } from '../useTileReorder'
import type { useSimilarSlides } from './useSimilarSlides'
import { SimilarMark } from './SimilarControls'
import { slideRatio } from './songObjects'

const SlidePreview = memo(SlideContent)

interface Props {
  similar: ReturnType<typeof useSimilarSlides>
  slides: Slide[]
  selected: Slide | null
  material: Material
  presentation: string
  changed: Set<string>
  saving: boolean
  onPlace: PlaceTile
  go: (slide: Slide) => void
  add: () => void
  marked: Set<string>
  capture: (e: MouseEvent) => void
  grid: boolean
  setGrid: (grid: boolean) => void
  strip: boolean
}

export function SlideNavigator({ similar, slides, selected, material, presentation, changed, saving, onPlace, go, add, marked, capture, strip, grid, setGrid }: Props) {
  const activeTile = useRef<HTMLButtonElement>(null)
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 840px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 840px)')
    const resize = () => setNarrow(query.matches)
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [])
  const tileDrag = useTileReorder(presentation, strip || narrow, onPlace)
  useEffect(() => {
    activeTile.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [selected?.id, grid, strip, narrow])

  return <nav className="studio-navigator" aria-label={uiText("Слайды презентации")} data-strip={strip}>
    <div className="studio-pane-heading"><h3>{uiText("Слайды ")}<span>{slides.length}</span></h3>
      <button className="icon-button" type="button" title={selected?.kind === 'song' ? uiText("Новый слайд песни после текущего") : uiText("Новый слайд")} aria-label={uiText("Новый слайд")}
        disabled={saving || slides.length >= 300} onClick={add}><Plus size={17} /></button>
    </div>
    {!strip && <div className="navigator-view">
      <button type="button" aria-pressed={!grid} disabled={saving} onClick={() => setGrid(false)}><GalleryVerticalEnd size={14}/>{uiText("Кадры")}</button>
      <button type="button" aria-pressed={grid} disabled={saving} onClick={() => setGrid(true)}><Scissors size={16}/>{uiText("Разбивка")}</button>
    </div>}
    <div className="studio-slide-list" onClickCapture={capture}>
      {slides.map((slide, index) => {
        const current = slide.id === selected?.id
        const content = current ? material : slide
        return <div className="studio-slide-entry" key={slide.id} data-marked={marked.has(slide.id)} {...tileDrag(slide.id, !saving)}>
          <button type="button" data-slide={index} disabled={saving} title={content.title + (content.text ? ' · ' + content.text : '')} aria-current={current ? 'true' : undefined}
            aria-label={`${index + 1}. ${content.title}`} ref={current ? activeTile : undefined} onClick={() => go(slide)}>
            <span className="studio-slide-number" data-changed={changed.has(slide.id)}>{index + 1}</span>
            <div className="studio-slide-preview" aria-hidden="true" style={{ aspectRatio: slideRatio(content) }}>
              <SlidePreview material={content} />
            </div>
            <span className="studio-slide-name"><SimilarMark similar={similar} id={slide.id}/>{slide.section}</span>
            {slide.reprise ? <Link2 size={15} aria-label={uiText("Связанный повтор")}/> : !strip && <GripVertical size={15} aria-hidden="true" />}
          </button>
        </div>
      })}
      {!selected && <p className="studio-new-slide">{uiText("Новый слайд")}</p>}
    </div>
    <small className="reorder-hint">{uiText("Порядок сохраняется по Ctrl+S")}</small>
  </nav>
}
