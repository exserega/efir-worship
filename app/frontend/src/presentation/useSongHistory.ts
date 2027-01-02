import { useLayoutEffect, useRef, useState } from 'react'
import type { Material, State } from '../protocol'
import type { MonitorMode } from './OutputDock'
import type { SongDesk } from './songDesk'
import type { LibraryOperation } from './libraryProtocol'

export interface DeckView {
  layout: 'grid' | 'list' | 'text' | 'lines'
  filter: string | null
  search: string
  additional: boolean
  styled: boolean
  lineWidth: number
  tileSize: number
  top: number
  left: number
}

interface Preview {
  slide: string
  overlay: Material | null
  monitor: MonitorMode
}

interface Place extends Preview {
  presentation: string
  item: string | null
  title: string
  view?: DeckView
}

export type SongHistory = ReturnType<typeof useSongHistory>

export function useSongHistory(state: State | null | undefined, enabled: boolean, command: SongDesk['command'],
  preview: Preview, select: (id: string) => void, setOverlay: (value: Material | null) => void,
  monitor: (mode: MonitorMode) => void) {
  const capture = useRef<(() => DeckView) | null>(null)
  const [stack, setStack] = useState<Place[]>([])
  const [target, setTarget] = useState<Place>()
  const library = state?.library
  const presentation = library?.presentation_id
  const item = library?.item_id

  useLayoutEffect(() => {
    setStack([])
    setTarget(undefined)
  }, [state?.epoch, library?.plan_id])

  useLayoutEffect(() => {
    if (target && target.presentation === presentation && target.item === item) {
      select(target.slide)
      setOverlay(target.overlay)
      monitor(target.monitor)
    } else {
      setTarget(undefined)
      select('')
      setOverlay(null)
    }
  }, [presentation, item, target, select, setOverlay, monitor])

  // Запоминаем сетку до запроса. Обновление по WebSocket может прийти раньше ответа.
  function currentPlace(): Place | undefined {
    if (state && presentation) return { ...preview, presentation, item:item ?? null, title:state.title, view:capture.current?.() }
  }

  function libraryCommand(operation: LibraryOperation, service: boolean, opened: (next: State) => string | undefined) {
    const outside = (service || !!item) && ((operation.kind === 'open_presentation' && !operation.item_id) ||
      (operation.kind === 'catalog_add' && operation.mode === 'open' && !operation.new_plan))
    const source = outside ? currentPlace() : undefined
    return command({ action:'library', operation }, (_, next) => {
      if (operation.kind !== 'open_presentation' && operation.kind !== 'fork_song' &&
          !(operation.kind === 'catalog_add' && (operation.mode === 'open' || operation.new_plan))) return
      if (source && library?.plan_id === next.library?.plan_id) {
        if (source.presentation !== next.library?.presentation_id || source.item !== next.library?.item_id)
          setStack(old => [...old, source])
      } else setStack([])
      const found = opened(next)
      const at = next.library
      setTarget(found && at?.presentation_id ? { presentation:at.presentation_id, item:at.item_id ?? null,
        title:next.title, slide:found, overlay:null, monitor:'draft' } : undefined)
      setOverlay(null)
      select(found || next.plan[0]?.id || '')
    })
  }

  // Один запрос привязывает показ к позиции, в том числе при повторе песни.
  // До подтверждения с сервера не меняем ни подготовку, ни положение сетки.
  function selectPosition(itemId: string, slideId: string, mode: 'prepare' | 'publish' = 'publish') {
    const row = library?.items.find(entry => entry.id === itemId)
    if (!enabled || !row) return
    const view = item ? capture.current?.() : undefined
    void command(mode === 'publish'
      ? { action:'publish', targets:'program', slide_id:slideId, item_id:itemId }
      : { action:'library', operation:{ kind:'open_presentation', item_id:itemId, presentation_id:row.presentation_id } },
    (_, next) => {
      if (next.library?.item_id !== itemId) return
      setStack([])
      setTarget({ presentation:row.presentation_id, item:itemId, title:next.title,
        slide:slideId || next.plan[0]?.id || '', overlay:null, monitor:mode === 'publish' ? 'program' : 'draft',
        view:view && { ...view, filter:null, search:'', left:0 } })
    })
  }

  // «Дальше» и «Вернуть как было» могли открыть другую позицию плана. Показываем в ней слайд программы.
  function follow(next: State) {
    const opened = next.library
    const slide = next.program.base_id ?? ''
    if (opened?.item_id === item && opened?.presentation_id === presentation) return select(slide)
    if (!opened?.presentation_id) return
    setStack([])
    setTarget({ presentation:opened.presentation_id, item:opened.item_id, title:next.title, slide,
      overlay:null, monitor:'program' })
  }

  const begin: SongDesk['begin'] = hit => {
    const source = hit.presentation_id !== presentation ? currentPlace() : undefined
    return next => {
      if (source) setStack(old => [...old, source])
      setTarget({ presentation:hit.presentation_id, item:next.library?.item_id ?? null,
        title:hit.title, slide:hit.slide_id, monitor:'draft', overlay:null })
    }
  }

  // Удалённую позицию не подменяем другим вхождением той же песни.
  const places = stack.filter(place => place.item
    ? library?.items.some(i => i.id === place.item && i.presentation_id === place.presentation)
    : library?.presentations.some(p => p.id === place.presentation))
  const blocked = !enabled || !!state?.advance_ms
  function back(first = false) {
    const index = first ? 0 : places.length - 1
    const place = places[index]
    if (!place || !state || blocked) return
    function restore(next: State) {
      if (next.library?.presentation_id !== place.presentation || next.library.item_id !== place.item) return
      setStack(places.slice(0, index))
      setTarget(next.plan.some(s => s.id === place.slide) ? place : { ...place, slide:'' })
    }
    if (presentation === place.presentation && item === place.item) return restore(state)
    void command({ action:'library', operation:{ kind:'open_presentation',
      presentation_id:place.presentation, item_id:place.item ?? undefined } }, (_, next) => restore(next))
  }
  function shortcut(event: KeyboardEvent) {
    if (!places.length || !event.altKey || event.key !== 'ArrowLeft' || event.ctrlKey || event.shiftKey ||
        document.querySelector('[role="menu"]:not([popover]), :popover-open') ||
        (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]'))) return false
    event.preventDefault()
    if (!event.repeat) back()
    return true
  }
  return { begin, back, follow, shortcut, selectPosition, blocked, previous:places.at(-1), first:places.length > 1 ? places[0] : undefined,
    capture, target, libraryCommand }
}
