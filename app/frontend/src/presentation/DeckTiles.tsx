import { numberSign, uiText } from '../i18n.ts'
import { withPair } from './languages/types'
import { AudioLines, BookOpen, CircleDot, Search } from 'lucide-react'
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react'
import { currentInProgram, slideDestinations } from '../display/frame'
import { TileVisual, type TileBackdrop } from './TileBackdrop'
import { kindIcons } from '../display/SlideContent'
import { displayVerse } from '../display/verseLayout'
import { useCompactNames } from '../screens/OutputNames'
import type { Slide } from '../protocol'
import { slideRatio } from './editor/songObjects'
import { SlideIndicators } from './SlideIndicators'
import type { SlideMenuAnchor } from './SlideMenu'
import type { SlideControl, useSlideTools } from './useSlideTools'
import type { DeckView, SongHistory } from './useSongHistory'
import type { SongHint } from './songDesk'
import { useTileReorder, type PlaceTile } from './useTileReorder'
import { sectionColors } from './sectionColors'
import type { LibraryView } from './libraryProtocol'

export interface TileOptions extends Pick<SlideControl, 'state' | 'command'> {
  layout: DeckView['layout']
  tileSize: number
  lineWidth: number
  additional: boolean
  styled: boolean
  backdrop: TileBackdrop
  connected: boolean
  enabled: boolean
  onSelect: (id:string) => void
  onPlanSelect: SongHistory['selectPosition']
  onPlace: PlaceTile
  tools: ReturnType<typeof useSlideTools>
  setMenu: (menu:SlideMenuAnchor) => void
}

interface Props extends TileOptions {
  neighbor?: LibraryView['items'][number]
  visibleSlides: Slide[]
  numbers?: ReadonlyMap<string,number>
  selectedId?: string
  songHint?: SongHint
  children?: ReactNode
}

// Простые ← и → ведут показ. Рамку без показа двигают ↑, ↓ и Shift со стрелкой.
/** Переход к соседней песне ленты. Незагруженная песня тоже остановка, иначе Enter покажет следующую за ней. */
export function leaveSong(from: HTMLElement, forward: boolean) {
  const container = from.closest('.plan-flow')
  if (!container) return false
  const songs = Array.from(container.querySelectorAll<HTMLElement>('.slide-deck, .flow-neighbor[data-wait]'))
  const direction = forward ? 1 : -1
  for (let i = songs.indexOf(from) + direction; songs[i]; i += direction) {
    if (songs[i].dataset.wait) {
      songs[i].dataset.enter = forward ? 'first' : 'last'
      songs[i].focus()
      return true
    }
    const tiles = songs[i].querySelectorAll<HTMLElement>('.slide-tile')
    if (!tiles.length) continue
    tiles[forward ? 0 : tiles.length - 1].focus()
    return true
  }
  return false
}

function navigateSlides(event: KeyboardEvent<HTMLDivElement>, layout: DeckView['layout']) {
  if (!event.shiftKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  const tile = (event.target as HTMLElement).closest<HTMLButtonElement>('.slide-tile')
  if (!tile) return
  const tiles = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.slide-tile'))
  const index = tiles.indexOf(tile)
  const columns = layout === 'grid' || layout === 'lines' ? getComputedStyle(event.currentTarget).gridTemplateColumns.split(' ').length : 1
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[event.key]
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? tiles.length - 1 : step === undefined ? -1 : index + step
  if (tiles[next]) {
    event.preventDefault()
    tiles[next].focus()
  } else if (step) {
    if (leaveSong(event.currentTarget, step > 0)) event.preventDefault()
  }
}

export function DeckTiles({ layout, tileSize, lineWidth, additional, styled, backdrop, connected, enabled, onSelect, onPlace, command,
  tools, setMenu, neighbor, visibleSlides, selectedId, state, numbers, songHint, children, onPlanSelect }: Props) {
  const names = useCompactNames()
  const destinations = connected ? slideDestinations(state, names, neighbor?.presentation_id, neighbor?.id) : new Map<string,string[]>()
  const lines = layout === 'lines'
  const tileDrag = useTileReorder(state.library?.item_id ?? state.title, layout === 'grid' || lines, onPlace)
  const colors = sectionColors(neighbor ? visibleSlides : state.plan)
  const slideNumbers = numbers ?? new Map(visibleSlides.map((s,i) => [s.id,i+1]))
  const repeats = songHint && songHint.positions.length > 1
  const inProgram = (id:string) => neighbor
    ? !state.program.overlay && state.program.base_item_id === neighbor.id && state.program.base_id === id
    : currentInProgram(state,id)
  return (
  <div className={'slide-deck deck-' + layout} data-styled={styled} onKeyDown={(event) => navigateSlides(event, layout)}
    style={layout === 'grid' || lines ? { '--tile-size': (lines ? lineWidth : tileSize) + 'px' } as CSSProperties : undefined}>
    {children}
    {visibleSlides.map(item => {
      const position = neighbor ?? state.library?.items.find(p=>p.id===state.library?.item_id)
      const pair = (position?.id===state.program.base_item_id && state.program.base_id && state.program.live_pair)
        || position?.song_pair
      const shown = item.kind === 'scripture' ? displayVerse(item) : pair ? withPair(item,pair) : item
      const KindIcon = kindIcons[item.kind]
      const singing = !item.disabled && songHint?.slideIds.includes(item.id)
      const marker = repeats ? uiText("Вариант") : songHint?.approximate ? uiText("Возможно") : uiText("Сейчас поют")
      const active = selectedId === item.id
      const routes = destinations.get(item.id)
      const onOutput = Boolean(routes)
      const number = slideNumbers.get(item.id)
      const covered = connected && !routes && !!state.program.overlay && state.program.base_id === item.id &&
        (!state.program.base_item_id || state.program.base_item_id === (neighbor?.id ?? state.library?.item_id))
      const action = item.disabled ? uiText("Подготовить без показа") : inProgram(item.id)
        ? uiText("Снять слайд с программы и подключённых выходов, оставить фон")
        : uiText('Показать в программе · ') + numberSign + number
      const hint = [action, routes && uiText("На выходе · ") + routes.join(', '), item.section, item.label].filter(Boolean).join(' · ')
      const caption = item.kind === 'song' && item.reference ? item.reference
        : item.section
      return <button type="button" key={item.id} {...(!neighbor ? tileDrag(item.id, enabled) : {})}
        disabled={!enabled} data-slide={item.id} id={neighbor ? undefined : 'deck-slide-' + item.id}
        aria-pressed={active} aria-current={onOutput ? 'true' : undefined}
        className={'slide-tile tile-' + item.kind + (onOutput ? ' tile-live' : '')}
        style={{ ...colors.get(item.id), '--slide-ratio': item.kind === 'scripture' ? 'var(--audience-ratio)' : slideRatio(item) } as CSSProperties}
        data-singing={singing || undefined} data-approximate={singing && songHint?.approximate || undefined}
        data-confirmed={singing && inProgram(item.id) || undefined}
        data-disabled={item.disabled || undefined}
        title={item.title + ' · ' + hint + (neighbor ? uiText(" · ПКМ — подготовить") : '')} aria-description={hint}
        aria-label={(singing ? marker + ' · ' : '') + item.title + (item.kind === 'song' && item.reference ? ' · ' + item.reference : '')}
        aria-haspopup={neighbor ? undefined : "menu"}
        onBlur={event => { delete event.currentTarget.dataset.jump }}
        onContextMenu={(event) => {
          if (!enabled) return
          event.preventDefault()
          if (neighbor) onPlanSelect(neighbor.id, item.id, 'prepare')
          else setMenu({ slide: item, origin: event.currentTarget, x: event.clientX, y: event.clientY })
        }}
        onKeyDown={(event) => {
          if (event.repeat && event.key === 'Enter') { event.preventDefault(); return }
          if (enabled && !neighbor) tools.commands(item).shortcut(event)
          if (!enabled || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return
          event.preventDefault()
          if (neighbor) return onPlanSelect(neighbor.id, item.id, 'prepare')
          const { x, bottom } = event.currentTarget.getBoundingClientRect()
          setMenu({ slide: item, origin: event.currentTarget, x, y: bottom })
        }}
        onClick={event => {
          // Двойной щелчок показывает слайд. Без этой проверки второе нажатие сразу снимало бы его.
          if (event.detail > 1) return
          if (!neighbor) onSelect(item.id)
          else if (inProgram(item.id) && !item.disabled) void command({action:'clear_slide', targets:'program'})
          else onPlanSelect(neighbor.id, item.id, item.disabled ? 'prepare' : 'publish')
        }}>
        {layout === 'grid' && <TileVisual item={shown} styled={styled} backdrop={backdrop}/>}
        <div className="tile-label">
          <span className="tile-number">{slideNumbers.get(item.id)}</span>
          {lines ? <strong>{item.section}</strong> :
            <>{layout !== 'grid' && <KindIcon size={14} />}<strong>{layout === 'grid' ? caption : item.title}</strong></>}
          {item.label && <span className="slide-note" style={{ borderColor:item.label_color }}>{item.label}</span>}
          {layout !== 'grid' && <SlideIndicators item={item}/>}
          {singing && <span className="song-marker" data-approximate={songHint?.approximate || undefined} title={marker}>
            {songHint?.approximate ? <Search size={13}/> : <AudioLines size={14}/>}
            <span>{marker}</span>
          </span>}
          {routes && <span className="on-output" title={uiText("На выходе · ") + routes.join(', ')}>
            <CircleDot size={13}/><span>{routes.join(' · ')}</span>
          </span>}
          {covered && <span className="under-verse" title={uiText("Слайд вернётся на экран, когда стих снимут")}>
            <BookOpen size={13}/><span>{uiText("Под стихом")}</span>
          </span>}
        </div>
        {lines && <p>{shown.text || item.title}</p>}
        {lines && item.kind === 'scripture' && item.reference && <small>{item.reference}</small>}
        {lines && (additional || !shown.text) && shown.style?.composition?.additional.map((box,i) =>
          box.text && <small key={i}>{box.text}</small>)}
        {caption && !lines && layout !== 'grid' && <small title={caption}>{caption}</small>}
        {layout === 'text' && <p>{shown.text}</p>}
      </button>
    })}
  </div>
  )
}
