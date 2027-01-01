import { uiText } from '../i18n.ts'
import { createContext } from 'react'
import type { MediaAsset } from '../media/types'
import type { Slide, State } from '../protocol'

/** Названия действий слайда, для которых материал удалён. */
export function missingActions(slide: Slide, state: Pick<State, 'macros' | 'timers' | 'props'>, files: ReadonlyMap<string, MediaAsset>) {
  const actions = slide.actions
  if (!actions) return []
  const lost: string[] = []
  // Пустой список означает и ещё не загруженную медиатеку, поэтому по нему не предупреждаем.
  if (actions.media && files.size && !files.has(actions.media)) lost.push(uiText("Фон удалён"))
  if (actions.macro && !state.macros?.some(item => item.id === actions.macro)) lost.push(uiText("Макрос удалён"))
  if (actions.timer && !state.timers?.some(item => item.id === actions.timer)) lost.push(uiText("Таймер удалён"))
  if (actions.prop && !state.props?.some(item => item.id === actions.prop)) lost.push(uiText("Оверлей удалён"))
  return lost
}

export const MissingActions = createContext<(slide: Slide) => string[]>(() => [])
