import { uiText } from '../i18n.ts'
import { useEffect, useRef } from 'react'
import type { Command, Material, Slide, State, Verse } from '../protocol'
import { currentInProgram, sameVerse } from '../display/frame'
import { useVerseNeighbors } from '../scripture/useVerseNeighbors'
import type { MonitorMode } from './OutputDock'
import { operatorId } from './useSlideAudio'

interface Options {
  state?: State | null
  enabled: boolean
  slide?: Slide
  overlay: Material | null
  monitor: MonitorMode
  command: (payload: Command, applied?: (slide: Slide | undefined, next: State) => void) => Promise<boolean>
  showVerse: (verse: Verse) => Promise<boolean>
  // Команда показа выполнена. Подготовка сбрасывается, выбор идёт за программой.
  onShown: (next: State) => void
}

export interface StepTarget {
  // Строка песни, адрес стиха или название следующей позиции плана.
  label: string
  // Материал подготовил оператор, это не соседний кадр.
  prepared?: boolean
  run: () => void
}

export type ShowStep = ReturnType<typeof useShowStep>

function firstLine(slide: Slide) {
  return slide.text.split('\n').find(line => line.trim())?.trim() || slide.title
}

export function useShowStep({ state, enabled, slide, overlay, monitor, command, showVerse, onShown }: Options) {
  const program = state?.program
  const shownVerse = program?.overlay?.kind === 'scripture' ? program.overlay : null
  const verses = useVerseNeighbors(shownVerse, state?.verse_templates.audience)
  const library = state?.library
  // Снятый слайд остаётся точкой отсчёта: сервер продолжит песню с этого же места.
  const place = program?.base_id
    ? { slide_id:program.base_id, item_id:program.base_item_id, presentation_id:program.base_presentation_id }
    : state?.step_from
  const open = !!place && !!state?.plan.some(s => s.id === place.slide_id) &&
    (!place.presentation_id || place.presentation_id === library?.presentation_id) &&
    (!library?.item_id || !place.item_id || place.item_id === library.item_id)

  // Клавиша держит фокус на прежней плитке. Переносим его к показанной, чтобы рамка не отставала.
  // До ответа сервера плитки отключены и фокус не примут.
  const moved = useRef(false)
  useEffect(() => {
    if (!moved.current || !enabled || !program?.base_id) return
    moved.current = false
    const id = program.base_id
    const frame = requestAnimationFrame(() => {
      const tile = document.getElementById('deck-slide-' + id)
      tile?.scrollIntoView({ block:'nearest', inline:'nearest' })
      if (document.activeElement === document.body || document.activeElement?.matches('.slide-tile')) tile?.focus({ preventScroll:true })
    })
    return () => cancelAnimationFrame(frame)
  }, [program?.base_id, library?.item_id, enabled])

  function step(direction: 1 | -1) {
    moved.current = true
    void command({ action:'step', direction, owner:operatorId }, (_, next) => onShown(next))
      .then(done => { if (!done) moved.current = false })
  }

  function publish(material: Material | Slide, chosen?: Slide) {
    moved.current = !!chosen
    void command(chosen ? { action:'publish', targets:'program', slide_id:chosen.id }
      : { action:'overlay', targets:'program', material:material as Material }, (_, next) => onShown(next))
  }

  function verse(target?: Verse): StepTarget | undefined {
    return target && { label:target.reference, run:() => void showVerse(target) }
  }

  // На краю песни сервер откроет соседнюю позицию плана. Здесь только подпись к этому же правилу.
  function around(direction: 1 | -1): StepTarget | undefined {
    if (!state || !place) return
    const run = () => step(direction)
    if (!open) return direction === -1 ? { label:uiText("к показанной песне"), run } : undefined
    const at = state.plan.findIndex(s => s.id === place.slide_id)
    const rest = direction === 1 ? state.plan.slice(at + 1) : state.plan.slice(0, at).reverse()
    const sibling = rest.find(s => !s.disabled)
    if (sibling) return { label:firstLine(sibling), run }
    const items = library?.items ?? []
    const position = items.findIndex(i => i.id === library?.item_id)
    if (position < 0) return
    const rows = direction === 1 ? items.slice(position + 1) : items.slice(0, position).reverse()
    for (const row of rows) {
      const file = library?.presentations.find(p => p.id === row.presentation_id)
      if (file?.count) return { label:file.title, run }
    }
  }

  function forward(): StepTarget | undefined {
    if (!state || !program) return
    // Подготовленное оператором важнее порядка плана.
    if (monitor === 'draft' && overlay && !(shownVerse && sameVerse(overlay, shownVerse)))
      return { label:overlay.reference || overlay.title, prepared:true, run:() => publish(overlay) }
    const chosen = slide && !slide.disabled ? slide : undefined
    if (monitor === 'draft' && chosen && !currentInProgram(state, chosen.id))
      return { label:firstLine(chosen), prepared:true, run:() => publish(chosen, chosen) }
    if (shownVerse) return verse(verses.next)
    if (open) return around(1)
    const start = chosen ?? state.plan.slice(slide ? state.plan.indexOf(slide) : 0).find(s => !s.disabled)
    return start && { label:firstLine(start), run:() => publish(start, start) }
  }

  const next = forward()
  const previous = shownVerse ? verse(verses.previous) : around(-1)
  const waiting = !!shownVerse && !verses.loaded
  const end = waiting ? uiText("Ищу стих…") : shownVerse ? uiText("Дальше стихов нет")
    : place ? uiText("Конец плана") : uiText("Выберите материал")
  return { next, previous, end, waiting, verse:!!shownVerse,
    restore:state?.restore ? { label:state.restore === 'Пустой экран' ? uiText("Пустой экран") : state.restore, run:() => {
      moved.current = true
      void command({ action:'restore_show' }, (_, value) => onShown(value))
    } } : undefined }
}
