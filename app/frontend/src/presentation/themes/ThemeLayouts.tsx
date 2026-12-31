import { Paintbrush, Plus, Trash2 } from 'lucide-react'
import { memo, useEffect, useRef } from 'react'
import type { Slide } from '../../protocol'
import { SlideContent } from '../../display/SlideContent'
import { slideRatio } from '../editor/songObjects'
import type { ThemeLayout } from '../slideTools'
import { layoutName } from './sceneDraft'

const Preview = memo(SlideContent)
export interface Trial { slide:Slide; number:number; dressed?:Slide }

interface Props {
  strip:boolean
  items:ThemeLayout[]
  samples:Slide[]
  active:number
  choose:(index:number) => void
  remove:(index:number) => void
  spread:() => void
  trials:Trial[]
  source:Slide
  matched:boolean
  pick:(slide:Slide) => void
  adopt?:() => void
}

export function ThemeLayouts({ strip,items,samples,active,choose,remove,spread,trials,source,matched,pick,adopt }:Props) {
  const current = useRef<HTMLButtonElement>(null)
  useEffect(() => { current.current?.scrollIntoView({ block:'nearest',inline:'nearest' }) },[source.id,strip])
  return <nav className="studio-navigator theme-layouts" aria-label="Макеты и слайды" data-strip={strip}>
    <div className="studio-pane-heading"><h3>Макеты <span>{items.length}</span></h3></div>
    <div className="studio-slide-list">
      {!strip && <>
        <div className="layout-cards">
          {items.map((item,i) => <div key={i} className="theme-layout">
            <button type="button" aria-label={'Макет '+(i+1)+' · '+layoutName(item)} aria-pressed={i === active} onClick={() => choose(i)}>
              <span className="studio-slide-preview" aria-hidden="true" style={{ aspectRatio:slideRatio(samples[i]) }}><Preview material={samples[i]}/></span>
              <span>{layoutName(item)}</span></button>
            {items.length > 1 && <button type="button" className="icon-button" title="Убрать макет" aria-label={'Убрать макет '+(i+1)}
              onClick={() => remove(i)}><Trash2 size={14}/></button>}
          </div>)}
        </div>
        {items.length > 1 && <button type="button" className="button layout-spread" title="Шрифты, цвета и эффекты этого макета. Расположение остальных сохранится"
          onClick={spread}><Paintbrush size={15}/>Стиль на все макеты</button>}
        <h4>Примерка на слайдах</h4>
      </>}
      {trials.map(({ slide,number,dressed }) => {
        const chosen = slide.id === source.id
        return <div key={slide.id} className="studio-slide-entry" data-missing={!dressed}>
          <button type="button" aria-label={'Примерить на слайде '+number+(dressed ? '' : '. Нет макета')} ref={chosen ? current : undefined}
            title={slide.text} aria-current={chosen ? 'true' : undefined} onClick={() => pick(slide)}>
            <span className="studio-slide-number">{number}</span>
            <div className="studio-slide-preview" aria-hidden="true" style={{ aspectRatio:slideRatio(dressed ?? slide) }}><Preview material={dressed ?? slide}/></div>
            <span className="studio-slide-name">{dressed ? slide.section || slide.title : 'Нет макета'}</span>
          </button>
          {!strip && chosen && adopt && <button type="button" className="button layout-adopt" onClick={adopt}>
            <Plus size={15}/>{matched ? 'Взять вид из слайда' : 'Добавить макет из слайда'}</button>}
        </div>
      })}
    </div>
  </nav>
}
