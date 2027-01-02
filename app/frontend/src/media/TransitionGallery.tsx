import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { useState } from 'react'
import { RotateCcw, Search, Star } from 'lucide-react'
import { MediaBackdrop } from './MediaBackdrop'
import { transitionGroups, transitions, type Options } from './options'
import { remember, savedEffects, type Effect } from './transitionHistory'
import type { MediaAsset, MediaFit } from './types'
import './transitions.css'

type Group = keyof typeof transitionGroups

interface Props {
  file: MediaAsset
  options: Options
  fit: MediaFit
  set: (patch: Partial<Options>) => void
}

export function TransitionGallery({ file, options, fit, set }: Props) {
  const [favorites, setFavorites] = useState(() => savedEffects('favorites'))
  const [recent, setRecent] = useState(() => savedEffects('recent'))
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<Group>('all')
  const [replay, setReplay] = useState(showNow)
  const current = options.transition as Effect
  const plain = current === 'cut' || current === 'instant'
  const starred = favorites.includes(current)
  const filtered = transitionGroups[group].effects.filter(id => transitions[id].toLowerCase().includes(query.trim().toLowerCase()))
  const filtering = group !== 'all' || Boolean(query)

  function select(id: Effect) {
    set({ transition: id })
    setReplay(showNow())
  }

  function toggleStar() {
    const next = starred ? favorites.filter(id => id !== current) : [...favorites, current]
    setFavorites(next)
    remember('favorites', next)
  }

  function grid(items: Effect[]) {
    return <div className="cue-grid">{items.map(id =>
      <button key={id} type="button" aria-pressed={id === current} onClick={() => select(id)}>
        <span className="cue-landscape"><span className="cue-in" data-transition={id}/></span>
        {transitions[id]}
      </button>)}</div>
  }

  const sample = { ...options, delay: 0, duration: 0, playback: 'loop', soft: false }
  return <>
    <div className="cue-gallery">
      <div className="cue-filter">
        <button type="button" onClick={() => { setGroup('all'); setQuery(''); setReplay(showNow()); set({ transition: 'cut', transition_ms: 500 }) }}>
          {uiText("По умолчанию")}</button>
        <select aria-label={uiText("Категория перехода")} value={group} onChange={e => setGroup(e.target.value as Group)}>
          {Object.entries(transitionGroups).map(([id, { label }]) => <option key={id} value={id}>{label}</option>)}
        </select>
        <div><Search size={14}/><input type="search" placeholder={uiText("Фильтр")} aria-label={uiText("Фильтр переходов")}
          value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
            if (e.key === 'Enter') { e.preventDefault(); if (filtered.length) select(filtered[0]) }
          }}/></div>
      </div>
      {!filtering && <>
        <h3>{uiText("Избранное")}</h3>
        {favorites.length ? grid(favorites) : <p>{uiText("Нажмите звезду рядом с названием перехода, чтобы добавить его в избранное.")}</p>}
        {recent.length > 0 && <><h3>{uiText("Недавние")}
          <button type="button" onClick={() => { setRecent([]); remember('recent', []) }}>{uiText("Убрать")}</button>
        </h3>{grid(recent)}</>}
      </>}
      <h3>{filtering ? uiText("Результаты") : uiText("Все")}</h3>
      {filtered.length ? grid(filtered) : <p>{uiText("Переходов не найдено. Измените фильтр.")}</p>}
    </div>
    <div className="cue-effect">
      <h3>{transitions[current]}
        <button type="button" className="icon-button" aria-pressed={starred}
          aria-label={starred ? uiText("Убрать из избранного") : uiText("Добавить в избранное")} onClick={toggleStar}>
          <Star size={17} fill={starred ? 'currentColor' : 'none'}/>
        </button>
      </h3>
      <div className="cue-sample cue-landscape">
        <MediaBackdrop key={replay} cue={{ asset: { ...file, options: sample },
          fit: options.fit ?? fit, start_ms: replay, paused_ms: replay }}/>
      </div>
      <button type="button" className="button" onClick={() => setReplay(showNow())}>
        <RotateCcw size={14}/>{uiText(" Проверить переход")}</button>
      <label>{plain ? uiText("Плавное снятие, мс") : uiText("Длительность, мс")}
        <input type="number" required min={100} max={10000} value={Number.isNaN(options.transition_ms) ? '' : options.transition_ms}
          onChange={e => set({ transition_ms: e.target.valueAsNumber })}/></label>
      <p>{plain ? (current === 'cut' ? uiText("Кадры быстро растворяются друг в друге.") : uiText("Кадр сменится сразу.")) +
        uiText(" Время применяется только при плавном снятии.") :
        uiText("Переход сработает при следующем запуске материала.")}</p>
    </div>
  </>
}
