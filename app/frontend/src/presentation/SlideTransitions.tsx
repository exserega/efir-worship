import { uiText } from '../i18n.ts'
import { useState } from 'react'
import { RotateCcw, Star } from 'lucide-react'
import { SlideContent } from '../display/SlideContent'
import type { Slide, SlideView } from '../protocol'
import { transitions } from '../media/options'
import { slideRatio } from './editor/songObjects'
import { basicView } from './slideTools'

type Effect = SlideView['transition']
const tabs = { all: uiText('Все'), favorites: uiText('Избранные'), recent: uiText('Недавние') }
const effects = Object.keys(transitions) as Effect[]

function read(key:string): Effect[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '[]')
    return effects.filter(e => Array.isArray(saved) && saved.includes(e)).sort((a,b) => saved.indexOf(a)-saved.indexOf(b))
  } catch { return [] }
}

const favorites = 'efir-slide-transition-stars'
const recent = 'efir-slide-transition-recent'
export function rememberTransition(key: Effect) {
  localStorage.setItem(recent, JSON.stringify([key, ...read(recent).filter(k => k !== key)].slice(0,6)))
}

export function SlideTransitions({ item, change, all, scope }: {
  item: Slide; change:(slide:Slide) => void; all:boolean; scope:(all:boolean) => void
}) {
  const view = item.view ?? basicView
  const [hover, point] = useState<Effect>()
  const [stars, setStars] = useState(() => read(favorites))
  const [tab, select] = useState('all')
  const [replay, repeat] = useState(0)
  const visible = tab === 'favorites' ? stars : tab === 'recent' ? read(recent) : effects
  const sample = hover ?? view.transition
  function update(patch:Partial<SlideView>) {
    change({ ...item, view:{ ...view, ...patch } })
    repeat(n => n + 1)
  }
  return <div className="transition-gallery">
    <div>
      <nav>{Object.entries(tabs).map(([id, name]) => <button key={id} type="button"
        aria-pressed={tab === id} onClick={() => select(id)}>{name}</button>)}</nav>
      <div className="transition-grid">
        {visible.map(key => <div key={key} className="transition-example">
          <button type="button" aria-label={transitions[key]} aria-pressed={key === view.transition}
            onPointerEnter={() => point(key)} onPointerLeave={() => point(undefined)}
            onFocus={() => point(key)} onBlur={() => point(undefined)}
            onClick={() => update({ transition:key, duration:view.duration || 500 })}>
            <span className="theme-sample" aria-hidden="true">
              <span className="cue-in slide-entrance" key={String(hover === key)} data-transition={key}
                style={hover === key ? {animationDuration:(view.duration || 500)+'ms'} :
                  {animationDuration:'1s', animationDelay:'-0.6s', animationTimingFunction:'linear', animationPlayState:'paused'}}><SlideContent material={item}/></span>
            </span>
            <span>{transitions[key]}</span>
          </button>
          <button type="button" className="favorite-effect" aria-label={uiText("В избранном · ") + transitions[key]}
            aria-pressed={stars.includes(key)} onClick={() => {
              const next = stars.includes(key) ? stars.filter(k => k !== key) : [...stars,key]
              setStars(next)
              localStorage.setItem(favorites, JSON.stringify(next))
            }}><Star size={13} fill={stars.includes(key) ? 'currentColor' : 'none'}/></button>
        </div>)}
      </div>
      {!visible.length && <p>{tab === 'favorites' ? uiText("Отметьте переход звёздочкой во вкладке «Все».") : uiText("Здесь появятся сохранённые переходы.")}</p>}
    </div>
    <section>
      <strong>{transitions[sample]}</strong>
      <div className="theme-sample" style={{ aspectRatio:slideRatio(item) }}>
        <div key={sample+replay} className="cue-in slide-entrance" data-transition={sample}
          style={{ animationDuration:(view.duration || 500)+'ms' }}><SlideContent material={item}/></div>
      </div>
      <button className="button" type="button" onClick={() => repeat(n => n + 1)}><RotateCcw size={14}/>{uiText('Повторить', 'play')}</button>
      <label>{uiText("Длительность, мс")}<input type="number" min={100} max={10000} step={50} required disabled={view.transition === 'cut' || view.transition === 'instant'}
        value={view.duration || ''} onChange={e => update({ duration:Number(e.target.value) })}/></label>
      <label>{uiText("Применить")}<select value={all ? 'all' : 'one'} onChange={e => scope(e.target.value === 'all')}>
        <option value="one">{uiText("Только этот слайд")}</option><option value="all">{uiText("Вся презентация")}</option>
      </select></label>
      <small>{uiText("Выбрано · ")}{transitions[view.transition]}</small>
    </section>
  </div>
}
