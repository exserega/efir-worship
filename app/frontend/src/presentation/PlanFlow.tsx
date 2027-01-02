import { countLabel, uiText } from '../i18n.ts'
import { ChevronDown, ChevronRight, Clapperboard, Music2, NotebookPen, Radio } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { DeckTiles, leaveSong, type TileOptions } from './DeckTiles'
import { usePlanSlides } from '../transport/planSlides'
import { PlanMedia } from './PlanMedia'
import type { LibraryView } from './libraryProtocol'
import type { SongHistory } from './useSongHistory'
import './plan-flow.css'

type Position = LibraryView['items'][number]
type Presentation = LibraryView['presentations'][number]

function Neighbors({ row, file, options }: { row:Position; file:Presentation; options:TileOptions }) {
  const host = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const { state, connected, layout } = options
  const same = row.presentation_id === state.library?.presentation_id
  const request = usePlanSlides(near && !same && file.count ? row.presentation_id : '', state.epoch,
    state.library?.catalog_version ?? 0, connected)
  const slides = same ? (near ? state.plan : undefined) : request.slides

  // Дальние песни открываем по мере приближения. Заголовки остаются адресуемыми.
  useEffect(() => {
    const element = host.current
    if (!element || near) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setNear(true)
    }, { root:element.closest('.deck-scroll'), rootMargin:'1000px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [near])
  const size = layout === 'lines' ? options.lineWidth : options.tileSize
  const width = slides ? 850 : (host.current?.clientWidth || 850)
  const columns = layout === 'list' || layout === 'text' ? 1 : Math.max(1, Math.floor((width - 14) / (size + 14)))
  const rowHeight = layout === 'grid' ? (width / columns - 14) * (file.canvas_height ?? 9) / (file.canvas_width || 16) + 35
    : layout === 'list' ? 38 : 100
  const height = Math.ceil(file.count / columns) * rowHeight

  const waiting = !!file.count && !slides
  // Курсор дождался слайдов: продолжаем с той стороны, откуда пришли стрелкой.
  useLayoutEffect(() => {
    const element = host.current
    if (!element || document.activeElement !== element) return
    if (request.failed) element.querySelector('button')?.focus()
    else if (slides) {
      const tiles = element.querySelectorAll<HTMLElement>('.slide-tile')
      tiles[element.dataset.enter === 'last' ? tiles.length - 1 : 0]?.focus({ preventScroll:true })
    }
  }, [slides, request.failed, options.enabled])

  return <div ref={host} className="flow-neighbor" tabIndex={-1} data-wait={waiting || undefined}
    role={waiting ? 'group' : undefined} aria-label={waiting ? file.title + uiText(" · слайды загружаются") : undefined}
    onKeyDown={event => {
      if (!waiting || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
      if (leaveSong(event.currentTarget, event.key === 'ArrowDown')) event.preventDefault()
    }}>
    {!file.count ? <p className="flow-loading">{uiText("В презентации пока нет слайдов.")}</p>
      : slides ? <DeckTiles {...options} neighbor={row} visibleSlides={slides}/>
      : request.failed ? <div className="flow-loading">{uiText("Не удалось загрузить слайды.")}
        <button className="button" type="button" disabled={!connected} onClick={request.retry}>{uiText("Повторить")}</button>
      </div>
      : <div className="flow-loading" style={{ minHeight:height }}>{connected ? uiText("Загрузка слайдов…") : uiText("Нет связи")}</div>}
  </div>
}

interface Props {
  children:ReactNode
  options:TileOptions
  filtered:boolean
  reset:() => void
  target:SongHistory['target']
}

function positionElement(host:HTMLElement, item:string) {
  return host.querySelector<HTMLElement>('[data-position="' + CSS.escape(item) + '"]')
}

// В узкой раскладке у всей страницы свой скролл. При загрузке плана двигаем только сетку.
function scrollInside(host:HTMLElement, node:HTMLElement | null, center = false) {
  if (!node) return
  const rect = node.getBoundingClientRect()
  const shift = center ? (host.clientHeight - rect.height) / 2 : 0
  host.scrollTop += rect.top - host.getBoundingClientRect().top - shift
}

export function PlanFlow({ options, filtered, reset, target, children }: Props) {
  const { state, onPlanSelect, enabled } = options
  const { library, program } = state
  const current = library?.item_id
  const items = library?.items ?? []
  const active = items.find(i => i.id === current)
  const files = new Map(library?.presentations.map(file => [file.id, file]))
  const flow = !filtered && (active ? items.length > 1 || !!active.extra
    : !library?.presentation_id && !!items.length)
  const [folded, updateFolded] = useState<Set<string>>(new Set())
  const host = useRef<HTMLDivElement>(null)
  const last = useRef('')
  const pending = useRef<{item:string; slide?:string} | undefined>(undefined)
  const order = items.map(i => i.id).join(',')
  const programItem = !program.overlay && program.base_id && items.find(i => i.id === program.base_item_id &&
    i.presentation_id === program.base_presentation_id)

  function fold(id:string, value:boolean) {
    updateFolded(previous => {
      if (previous.has(id) === value) return previous
      const next = new Set(previous)
      if (value) next.add(id)
      else next.delete(id)
      return next
    })
  }

  function track() {
    if (!host.current) return
    const top = host.current.getBoundingClientRect().top + 27
    const first = Array.from(host.current.querySelectorAll<HTMLElement>('[data-position]'))
      .find(row => row.getBoundingClientRect().bottom > top)
    const id = first?.dataset.position ?? current ?? ''
    if (last.current === id) return
    last.current = id
    window.dispatchEvent(new CustomEvent('efir-view-item',{detail:id}))
  }

  function reveal() {
    const jump = pending.current
    if (!jump || !host.current) return
    const row = positionElement(host.current, jump.item)
    if (!row) {
      if (jump.slide && current === jump.item) {
        scrollInside(host.current, document.getElementById('deck-slide-' + jump.slide), true)
        pending.current = undefined
      }
      return
    }
    const tile = jump.slide && row.querySelector<HTMLElement>('[data-slide="' + CSS.escape(jump.slide) + '"]')
    scrollInside(host.current, tile || row, !!tile)
    if (!jump.slide || tile) pending.current = undefined
    track()
  }

  function jump(item:string, slide?:string) {
    fold(item, false)
    reset()
    pending.current = { item, slide }
    requestAnimationFrame(reveal)
  }

  useLayoutEffect(() => {
    if (!flow || !current || target?.item === current) return
    jump(current)
  }, [current, flow])

  useEffect(() => {
    function select(event:Event) { jump((event as CustomEvent<string>).detail) }
    function toProgram() {
      if (!programItem || !program.base_id) return
      if (!active) onPlanSelect(programItem.id,program.base_id,'prepare')
      else jump(programItem.id,program.base_id)
    }
    window.addEventListener('efir-scroll-item',select)
    window.addEventListener('efir-scroll-program',toProgram)
    return () => {
      window.removeEventListener('efir-scroll-item',select)
      window.removeEventListener('efir-scroll-program',toProgram)
    }
  })

  useLayoutEffect(() => {
    const element = host.current
    if (!element) return
    let width = element.clientWidth
    const observer = new ResizeObserver(() => {
      if (pending.current) reveal()
      if (width !== element.clientWidth) {
        width = element.clientWidth
        const position = last.current && positionElement(element,last.current)
        if (position && position.dataset.active === 'true') {
          scrollInside(element, position.querySelector('.slide-tile[aria-pressed=true]'), true)
        }
      }
      track()
    })
    observer.observe(element)
    for (const node of element.children) observer.observe(node)
    last.current = '-'
    track()
    return () => observer.disconnect()
  }, [order, current, flow])

  return (
    <div className={'deck-scroll' + (flow ? ' plan-flow' : '')} ref={host} onScroll={track}
      onWheel={() => { pending.current = undefined }}>
      {!flow ? children : items.map((row,index) => {
        const file = files.get(row.presentation_id)
        const extra = row.extra
        const open = row.id === current
        const hidden = folded.has(row.id)
        const Icon = file?.song ? Music2 : Clapperboard
        const Arrow = hidden ? ChevronRight : ChevronDown
        return <section className="flow-entry" key={row.id} data-position={row.id} data-active={open}>
          {extra ? extra.kind === 'section'
            ? <h3 className="flow-section" style={{ backgroundColor:extra.color }}>{extra.title}</h3>
            : extra.kind === 'note' ? <div className="flow-note"><NotebookPen size={15}/>
              <span><strong>{uiText("Оператору")}</strong> {extra.title}</span></div>
            : <PlanMedia extra={extra} itemId={row.id}/>
          : file && <>
            <header className="flow-heading">
              <button type="button" aria-expanded={!hidden} aria-label={(hidden ? uiText("Развернуть ") : uiText("Свернуть ")) + file.title}
                onClick={() => fold(row.id,!hidden)}><Arrow size={15}/></button>
              <span>{index + 1}</span><Icon size={14}/>
              <strong title={file.title}>{file.title}</strong>
              <small>{countLabel(file.count, uiText('сл.', 'one'), uiText('сл.'))}</small>
              {open ? <span>{uiText("Открыто")}</span> :
                <button type="button" disabled={!enabled} title={uiText("Открыть без показа")} onClick={() => {
                  fold(row.id,false)
                  onPlanSelect(row.id, '', 'prepare')
                }}>{uiText("Открыть")}</button>}
            </header>
            {!hidden && (open ? children : <Neighbors row={row} file={file} options={options}/>)}
          </>}
        </section>
      })}
    </div>
  )
}

export function ReturnToProgram({ options }: { options:TileOptions }) {
  const { program, library } = options.state
  if (!options.connected || program.overlay || !program.base_id ||
      !library?.items.some(i => i.id === program.base_item_id && i.presentation_id === program.base_presentation_id)) return null
  return <button type="button" className="flow-return" disabled={!options.enabled}
    title={uiText("Перейти к слайду программы без показа")}
    onClick={() => window.dispatchEvent(new Event('efir-scroll-program'))}><Radio size={14}/>{uiText("К программе")}</button>
}
