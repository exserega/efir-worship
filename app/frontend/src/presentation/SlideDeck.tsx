import { countLabel, numberSign, uiText } from '../i18n.ts'
import { currentInProgram } from '../display/frame'
import { LanguageBar } from './languages/LanguageBar'
import { LanguageButton } from './languages/LanguageButton'
import { TileBackdropPicker, useTileBackdrop } from './TileBackdrop'
import './deck-workspace.css'
import { DeckAutoplay } from './DeckAutoplay'
import { DeckTiles } from './DeckTiles'
import { PlanFlow, ReturnToProgram } from './PlanFlow'
import { SlideSettings } from './SlideSettings'
import { ThemeGallery } from './themes/ThemeGallery'
import { Advance } from './SlideIndicators'
import { MissingActions, missingActions } from './missingActions'
import { useSlideTools, type SlideControl } from './useSlideTools'
import { DeckNavigation } from './DeckNavigation'
import { sectionColors } from './sectionColors'
import type { PlaceTile } from './useTileReorder'
import { ArrowRightToLine, MoveHorizontal, ArrowLeft, ListMusic, AudioLines, ChevronLeft, ChevronRight, AlignLeft, Grid2X2, List, Music2, Palette, Plus, Search, Type, X } from 'lucide-react'
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react'
import type { Slide, State } from '../protocol'
import { SlideMenu } from './SlideMenu'
import type { SlideMenuAnchor } from './SlideMenu'

import type { DeckView, SongHistory } from './useSongHistory'
import type { SongHint } from './songDesk'

interface Props extends SlideControl {
  themes: boolean
  closeThemes: () => void
  play: React.ComponentProps<typeof DeckAutoplay>['play']
  onPlanSelect: SongHistory['selectPosition']
  onPlace: PlaceTile
  slides: Slide[]
  title: string
  hasPresentation: boolean
  connected: boolean
  onRename: (title: string) => Promise<boolean>
  songHint?: SongHint
  openSongs: (hit: SongHint) => void
  history: SongHistory
  selectedId?: string
  slideNumbers: ReadonlyMap<string, number>
  armed: boolean
  enabled: boolean
  message: string
  onClearMessage: () => void
  onSong: () => void
  onAdd: () => void
  onSelect: (id: string) => void
  onPrepare: (id: string) => void
}

type Layout = DeckView['layout']

function initialLayout(): Layout {
  const value = localStorage.getItem('efir-slide-layout')
  return value === 'lines' || value === 'list' || value === 'text' ? value : 'grid'
}

function defaultTileSize() {
  return Math.min(295, Math.max(205, Math.round(innerWidth * .128)))
}

function normalized(text: string) {
  return text.trim().toLowerCase().replaceAll('ё', 'е')
}

export function SlideDeck({ play, songHint, openSongs, history, state, command, onPlace, onPlanSelect, slides, title, hasPresentation, connected, onRename, selectedId, slideNumbers, armed, enabled, message,
  themes, closeThemes, onClearMessage, onSong, onAdd, onSelect, onPrepare, onEdit, onAction, onDuplicate }: Props) {
  const outputs = [...Object.values(state.outputs), ...(state.stages ?? []).map(s => s.output)]
    .filter(out => armed && out.enabled !== false)
  const status = !connected ? uiText("Нет связи") : !outputs.length ? uiText("Подготовка")
    : outputs.every(out => out.black) ? uiText("Затемнение") : outputs.every(out => out.frozen && !out.black) ? uiText("Удержание")
    : uiText("Выходы · ") + outputs.length
  const [dismissed, dismiss] = useState('')
  const other = songHint && songHint.presentation_id !== state.library?.presentation_id
  useEffect(() => { if (!other) dismiss('') }, [other])
  const [layout, setLayout] = useState<Layout>(initialLayout)
  const lines = layout === 'lines'
  const [filter, setFilter] = useState<string | null>(null)
  const section = slides.some(item => item.section === filter) ? filter : null
  const [additional, setAdditional] = useState(() => localStorage.getItem('efir-lines-additional') === 'true')
  const [lineWidth, setLineWidth] = useState(() => Math.min(560, Math.max(160,
    Number(localStorage.getItem('efir-lines-width')) || Math.round(innerWidth * .032) * 5)))
  const backdrop = useTileBackdrop(connected)
  const [styled, setStyled] = useState(() => localStorage.getItem('efir-styled-thumbnails') !== 'false')
  const [tileSize, setTileSize] = useState(() => {
    const stored = Number(localStorage.getItem('efir-slide-size'))
    return stored >= 145 && stored <= 560 ? stored : defaultTileSize()
  })
  const [search, setSearch] = useState('')
  const panel = useRef<HTMLElement>(null)
  const { target, previous:back, first } = history
  useImperativeHandle(history.capture, () => () => ({
    filter:section, search, layout, additional, styled, lineWidth, tileSize,
    top:panel.current?.querySelector('.deck-scroll')?.scrollTop ?? 0,
    left:panel.current?.querySelector('.deck-navigation nav')?.scrollLeft ?? 0,
  }))
  useLayoutEffect(() => {
    if (!target || target.presentation !== state.library?.presentation_id) return
    const view = target.view
    setFilter(view?.filter ?? null)
    setSearch(view?.search ?? '')
    if (view) {
      setLayout(view.layout)
      setAdditional(view.additional)
      setStyled(view.styled)
      setLineWidth(view.lineWidth)
      setTileSize(view.tileSize)
    }
    const frame = requestAnimationFrame(() => {
      if (view) {
        panel.current?.querySelector('.deck-scroll')?.scrollTo(0, view.top)
        panel.current?.querySelector('.deck-navigation nav')?.scrollTo(view.left, 0)
      } else document.getElementById('deck-slide-' + target.slide)?.scrollIntoView({ block:'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [target, state.library?.presentation_id])
  useLayoutEffect(() => {
    if (!target || target.item !== state.library?.item_id) {
      setSearch('')
      setFilter(null)
    }
  }, [state.library?.item_id])
  const tools = useSlideTools({ state,command,onEdit,onAction,onDuplicate })
  const [menu, setMenu] = useState<SlideMenuAnchor | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])
  const terms = normalized(search).split(/\s+/).filter(Boolean)
  const colors = sectionColors(slides)
  const subset = section ? slides.filter(item => item.section === section) : slides
  const visibleSlides = terms.length ? subset.filter((item) => {
    const searchable = normalized([item.title, item.section, item.label, item.reference, item.text, ...(item.style?.composition?.additional.map((b) => b.text) ?? [])].join(' '))
    return terms.every((term) => searchable.includes(term))
  }) : subset
  const cancelAdvance = () => void command({ action:'cancel_advance' })
  const selected = slides.find(s => s.id === selectedId) ?? slides[0]
  const playingSlide = slides.find(s => currentInProgram(state,s.id))
  const activeIndex = visibleSlides.findIndex((item) => item.id === selectedId)
  const filteredNext = activeIndex < 0 ? visibleSlides : visibleSlides.slice(activeIndex+1)
  const previous = activeIndex > 0 ? visibleSlides.slice(0,activeIndex).reverse().find(s => !s.disabled) : undefined
  const next = filteredNext.find(s => !s.disabled)
  const reset = useCallback(() => { setSearch(''); setFilter(null) }, [])
  const options = { layout, styled, backdrop, state, command, onPlace, onPlanSelect, enabled, connected,
    lineWidth, tileSize, additional, tools, setMenu, onSelect }
  const feedback = tools.notice || message || state.slide_warning

  function prepare(item: Slide) {
    onPrepare(item.id)
    document.getElementById('deck-slide-' + item.id)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  function chooseLayout(view: Layout) {
    setLayout(view)
    if (selectedId) requestAnimationFrame(() => document.getElementById('deck-slide-' + selectedId)?.scrollIntoView({block:'nearest'}))
    localStorage.setItem('efir-slide-layout', view)
  }

  const repeats = songHint && songHint.positions.length > 1
  const songChange = other && dismissed !== songHint.presentation_id && <div className="song-change" role="status" data-held={songHint.held}>
    <button type="button" className="song-open" disabled={history.blocked}
      title={state.advance_ms ? uiText("Сначала остановите автопереход") : uiText("Открыть без показа · ") + songHint.title}
      aria-label={uiText("Открыть без показа · ") + songHint.title} onClick={() => openSongs(songHint)}>
      <AudioLines size={18}/>
      <span className="song-notice-text" data-short={songHint.held ? uiText('Было') : uiText('Другая песня')}>
        {songHint.held ? uiText('Последнее совпадение') : uiText('Возможно, другая песня')}</span>
      <strong>{songHint.title}</strong>
      <span className="song-place">{repeats
        ? songHint.positions.length > 3 ? songHint.positions.length + uiText(" вариантов") : numberSign + songHint.positions.join(uiText(" или №"))
        : <>{songHint.section && <span>{songHint.section} · </span>}{numberSign}{songHint.number}</>}</span>
      <span className="song-open-label">{uiText("Открыть")}</span><ChevronRight size={16}/>
    </button>
    <button type="button" aria-label={uiText("Скрыть подсказку о песне")} title={uiText("Скрыть подсказку")}
      onClick={() => dismiss(songHint.presentation_id)}><X size={17}/></button>
  </div>

  const { macros, timers, props } = state
  const missing = useCallback((item: Slide) => missingActions(item, { macros, timers, props }, backdrop.files),
    [macros, timers, props, backdrop.files])

  return (
    <MissingActions.Provider value={missing}>
    <main className="deck-panel" ref={panel}>
      <div className="workspace-heading">
        {back && <div className="song-history" role="group" aria-label={uiText("История песен")}>
          <button type="button" disabled={history.blocked} aria-keyshortcuts="Alt+ArrowLeft" aria-label={uiText("Назад · ") + back.title}
            title={state.advance_ms ? uiText("Сначала остановите автопереход") : uiText("Назад · ") + back.title + ' (Alt+←)'}
            onClick={() => history.back()}><ArrowLeft size={16}/><span>{uiText("Назад")}</span></button>
          {first && <button type="button" disabled={history.blocked}
            aria-label={(first.item ? uiText("К плану · ") : uiText("К началу · ")) + first.title} title={uiText("Вернуться · ") + first.title}
            onClick={() => history.back(true)}><ListMusic size={16}/><span>{first.item ? uiText("К плану") : uiText("К началу")}</span></button>}
        </div>}
        <DeckNavigation key={state.library?.item_id ?? title} slides={slides} colors={colors} title={title} enabled={enabled} hasPresentation={hasPresentation}
          filter={section} onFilter={setFilter} onRename={onRename} onJump={id => {
            setSearch('')
            setFilter(null)
            requestAnimationFrame(() => {
              const tile = document.getElementById('deck-slide-' + id)
              tile?.scrollIntoView({block:'start', inline:'nearest'})
              if (tile) {
                tile.dataset.jump = 'true'
                tile.focus({preventScroll:true})
              }
            })
          }}/>
        {songChange && <div className="deck-notice">{songChange}</div>}
        <LanguageButton state={state} enabled={enabled}/>
        <DeckAutoplay key={'autoplay:' + (state.library?.item_id ?? state.library?.presentation_id)} enabled={enabled}
          state={state} selected={selected} play={play} stop={cancelAdvance}/>
        <label className="deck-search compact-search" title={uiText("Найти слайд (/)")}>
          <Search size={15}/>
          <input type="search" id="find-slide" aria-label={uiText("Найти слайд")} placeholder={uiText("Найти слайд")} value={search}
            disabled={!hasPresentation} onChange={event => setSearch(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Escape') {
                event.preventDefault()
                setSearch('')
                event.currentTarget.blur()
              }
            }}/>
        </label>
        <span className={'mode ' + (connected && outputs.some(out => !out.black && !out.frozen) ? 'mode-live' : '')}><i className="dot" />
          {status}
        </span>
      </div>
      <LanguageBar state={state} enabled={enabled} command={command} error={message}/>
      {feedback && !tools.dialog && <div className="feedback" role="alert"><span>{feedback}</span>
        <button className="icon-button" type="button" aria-label={uiText("Закрыть сообщение")} onClick={() => {
          tools.notify('')
          onClearMessage()
          if (state.slide_warning) void command({ action:'cancel_advance' })
        }}><X size={16} /></button></div>}
      <PlanFlow options={options} filtered={!!section || !!terms.length} reset={reset}
        target={target}>
        <DeckTiles {...options} visibleSlides={visibleSlides} numbers={slideNumbers}
          songHint={other ? undefined : songHint} selectedId={selectedId}>
          {!visibleSlides.length && <p className="slide-empty muted">{
            !hasPresentation ? uiText("Откройте материал из плана или библиотеки.")
              : terms.length ? uiText("По этому запросу слайдов нет.") : <>
                {uiText("Добавьте первый слайд или вставьте текст песни целиком.")}
                <button type="button" className="button start-song" disabled={!enabled} onClick={onSong}>
                  <Music2 size={16}/>{uiText("Вставить песню")}</button>
              </>
          }</p>}
        </DeckTiles>
      </PlanFlow>
      <div className="deck-footer">
        <button className="icon-button" type="button" aria-label={uiText("Слайд")} title={uiText("Добавить слайд")}
          disabled={!enabled || !hasPresentation || slides.length >= 300} onClick={onAdd}><Plus size={17}/></button>
        <div className="deck-step" role="group" aria-label={uiText("Навигация по слайдам")}>
          <span className="step-label">{uiText("Подготовить")}</span>
          <button type="button" className="icon-button" title={uiText("Подготовить предыдущий слайд")} aria-label={uiText("Подготовить предыдущий слайд")}
            disabled={!previous} onClick={() => { if (previous) prepare(previous) }}><ChevronLeft size={17} /></button>
          <span>{activeIndex >= 0 ? `${activeIndex + 1} / ${visibleSlides.length}` : countLabel(visibleSlides.length, uiText('слайдов', 'one'), uiText('слайдов'))}</span>
          <button type="button" className="icon-button" title={uiText("Подготовить следующий слайд")} aria-label={uiText("Подготовить следующий слайд")}
            disabled={!next} onClick={() => { if (next) prepare(next) }}><ChevronRight size={17} /></button>
        </div>

        {selected && <button type="button" className="icon-button" aria-label={uiText("Переходы презентации")}
          title={uiText("Переходы презентации")} disabled={!enabled} onClick={() => tools.commands(selected).open('deckTransition')}>
          <ArrowRightToLine size={16}/></button>}
        {selected && selected.kind !== 'scripture' && !!selected.text.trim() &&
          <button className="icon-button" title={uiText("Бегущая строка из текста слайда")} aria-label={uiText("Бегущая строка из текста слайда")}
            aria-pressed={!!selected.view?.ticker} disabled={!enabled} onClick={() => tools.commands(selected).open('ticker')}>
            <MoveHorizontal size={16}/></button>}
        {playingSlide?.view?.ticker && !playingSlide.disabled &&
          !state.program.layers?.slide_ticker && state.library?.presentation_id &&
          <button type="button" className="button" disabled={!enabled}
            onClick={() => void command({action:'start_slide_ticker',slide_id:playingSlide.id,
              presentation_id:state.library!.presentation_id!})}>{uiText("Запустить строку")}</button>}
        {state.program.layers?.slide_ticker && <button type="button" className="button stop-advance" disabled={!enabled}
          onClick={() => void command({action:'stop_slide_ticker',targets:'program'})}><X size={14}/>{uiText("Снять строку")}</button>}
        <ReturnToProgram options={options}/>
        {connected && !!state.advance_ms && <Advance deadline={state.advance_ms} disabled={!enabled}
          cancel={cancelAdvance}/>}
        <div className="deck-view-controls" aria-label={uiText("Вид слайдов")}>
          <button className="icon-button view-choice" type="button" title={uiText("Сетка слайдов")} aria-label={uiText("Сетка слайдов")} aria-pressed={layout === 'grid'} onClick={() => chooseLayout('grid')}><Grid2X2 size={16} /></button>
          <button type="button" className="icon-button view-choice" title={uiText("Крупный текст в сетке только на пульте")}
            aria-label={uiText("Строки")} aria-pressed={lines} onClick={() => chooseLayout('lines')}>
            <AlignLeft size={16}/>
          </button>
          <button className="icon-button" type="button" title={uiText("Список")} aria-label={uiText("Список слайдов")} aria-pressed={layout === 'list'} onClick={() => chooseLayout('list')}><List size={17} /></button>
          <button className="icon-button" type="button" title={uiText("Текст")} aria-label={uiText("Текст слайдов")} aria-pressed={layout === 'text'} onClick={() => chooseLayout('text')}><Type size={17} /></button>
          {lines && <>
            {slides.some(s => s.style?.composition?.additional.length) && <button type="button"
              className="icon-button view-choice" aria-label={uiText("Дополнительные тексты")} aria-pressed={additional}
              title={uiText("Дополнительные блоки, включая перевод, только на пульте")} onClick={() => {
                localStorage.setItem('efir-lines-additional', String(!additional))
                setAdditional(!additional)
              }}>{uiText("2-й текст")}</button>}
            <input type="range" min={160} max={560} step={5} aria-label={uiText("Размер карточек строк")} value={lineWidth}
              onChange={e => {
                setLineWidth(Number(e.target.value))
                localStorage.setItem('efir-lines-width', e.target.value)
              }}/>
          </>}
          {layout === 'grid' && <>
            <TileBackdropPicker {...backdrop}/>
            <button className="icon-button" type="button" title={uiText("Оформление миниатюр")} aria-label={uiText("Оформление миниатюр")} aria-pressed={styled}
              onClick={() => {
                localStorage.setItem('efir-styled-thumbnails', String(!styled))
                setStyled(!styled)
              }}><Palette size={16} /></button>
            <input type="range" min={145} max={560} step={5} title={uiText("Размер миниатюр · двойной щелчок сбрасывает масштаб")}
              onDoubleClick={() => { localStorage.removeItem('efir-slide-size'); setTileSize(defaultTileSize()) }} aria-label={uiText("Размер миниатюр")}
            value={tileSize} onChange={(event) => {
              setTileSize(Number(event.target.value))
              localStorage.setItem('efir-slide-size', event.target.value)
            }} />
          </>}
        </div>
      </div>
      {menu && enabled && slides.includes(menu.slide) && <SlideMenu anchor={menu} tools={tools.commands(menu.slide)} onClose={closeMenu}/>}
      {tools.dialog?.tool==='create' && <ThemeGallery create mediaAsset={state.program.media?.asset} tools={tools}
        slides={slides} selected={tools.dialog.item} enabled={enabled} presentation={state.library?.presentation_id}
        close={tools.close} error={message}/>}
      {tools.dialog && tools.dialog.tool!=='create' && <SlideSettings settings={tools.dialog} tools={tools} state={state} error={message} enabled={enabled}/>}
      {themes && <ThemeGallery mediaAsset={state.program.media?.asset} tools={tools} slides={slides} selected={selected} enabled={enabled}
        presentation={state.library?.presentation_id} close={closeThemes} error={message}/>}
    </main>
    </MissingActions.Provider>
  )
}
