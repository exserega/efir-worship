import type { MediaCue } from '../media/types'
import { surfaces, type Material, type Output, type ShowLayers, type State, type Surface } from '../protocol'

// Те же назначения, что в backend/frames.py. Проверяем снимок выхода, а не изменяемый слайд.
export function materialFor(surface: Surface, source?: Material | null, layers?: ShowLayers) {
  const view = source?.view
  if (view && view.destination !== 'all' && view.destination !== surface) return null
  if (surface === 'audience' && view?.audience === 'media') return null
  if (surface === 'stage' && !layers?.template && layers?.stage_mode === 'timer') return null
  return source ?? null
}

export function stageShowsSlide(layers?: ShowLayers) {
  if (!layers?.template) return layers?.stage_mode !== 'timer'
  return !layers.hidden && layers.template.blocks.some(b => ['slide', 'current', 'title', 'reference'].includes(b.source))
}

export function visibleSlide(state: State, surface: Surface, output: Output = state.outputs[surface]) {
  if (!state.armed || output.enabled === false || output.black) return null
  const frozen = output.frozen
  const layers = frozen ? output.held_layers : output.layers
  const id = frozen ? output.held_base_id : output.overlay ? null : output.base_id
  const source = frozen ? output.held : output.base
  if (!id || !materialFor(surface, source, layers)) return null
  if (surface === 'stage' && !stageShowsSlide(layers)) return null
  return { id, presentation: frozen ? output.held_presentation_id : output.base_presentation_id,
    item:frozen ? output.held_item_id : output.base_item_id }
}

export function slideDestinations(state: State, names: Record<Surface, string>,
  presentation = state.library?.presentation_id, item = state.library?.item_id) {
  const destinations = new Map<string, string[]>()
  function add(surface: Surface, name: string, output: Output) {
    const slide = visibleSlide(state, surface, output)
    if (!slide || (slide.presentation && slide.presentation !== presentation)) return
    if (item && slide.item && slide.item !== item) return
    if (!slide.item && item !== state.library?.item_id) return
    const list = destinations.get(slide.id) ?? []
    list.push(name)
    destinations.set(slide.id, list)
  }
  for (const surface of surfaces) add(surface, names[surface], state.outputs[surface])
  for (const stage of state.stages ?? []) add('stage', stage.name, stage.output)
  return destinations
}

export function currentInProgram(state: State, id: string) {
  const { base_id, base_presentation_id, base_item_id, overlay } = state.program
  return !overlay && base_id === id && (!base_presentation_id || base_presentation_id === state.library?.presentation_id)
    && (!state.library?.item_id || !base_item_id || base_item_id === state.library.item_id)
}

function shownOn(state: State, names: Record<Surface, string>, shows: (output: Output, surface: Surface) => string | undefined) {
  const destinations = new Map<string, string[]>()
  function add(surface: Surface, name: string, output: Output) {
    if (!state.armed || output.enabled === false || output.black) return
    const id = shows(output, surface)
    if (id) destinations.set(id, [...destinations.get(id) ?? [], name])
  }
  for (const surface of surfaces) add(surface, names[surface], state.outputs[surface])
  for (const stage of state.stages ?? []) add('stage', stage.name, stage.output)
  return destinations
}

/** Фон закрыл бы камеру в OBS, поэтому его включают отдельно. Кадр переднего плана виден всегда. */
export function hiddenInObs(state: State, surface: Surface, media?: MediaCue | null) {
  return surface === 'obs' && !media?.clip && !state.preferences?.obs_background
}

// Файлы, которые выходы действительно показывают. Правила скрытия те же, что в backend/frames.py.
export function mediaDestinations(state: State, names: Record<Surface, string>) {
  return shownOn(state, names, (output, surface) => {
    const layers = output.frozen ? output.held_layers : output.layers
    const material = output.frozen ? output.held : output.overlay ?? output.base
    if (surface === 'audience' && material?.view?.audience === 'slide') return
    if (surface === 'stage' && (layers?.template || layers?.stage_mode === 'timer' || layers?.stage_mode === 'lyrics')) return
    const media = output.frozen ? output.held_media : output.media
    return hiddenInObs(state, surface, media) ? undefined : media?.asset.id
  })
}

export function sameVerse(a: Material, b: Material) {
  return a.kind === b.kind && a.reference === b.reference && a.translation === b.translation && a.text === b.text &&
    (a.parallel_translation ?? '') === (b.parallel_translation ?? '') && (a.parallel_text ?? '') === (b.parallel_text ?? '')
}

export function materialDestinations(state: State, names: Record<Surface, string>, shown: Material) {
  return shownOn(state, names, (output, surface) => {
    const layers = output.frozen ? output.held_layers : output.layers
    const material = materialFor(surface, output.frozen ? output.held : output.overlay ?? output.base, layers)
    if (!material || !sameVerse(material, shown) || (surface === 'stage' && !stageShowsSlide(layers))) return
    return 'shown'
  }).get('shown') ?? []
}
