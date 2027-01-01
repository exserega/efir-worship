import { uiText } from '../i18n.ts'
import { createContext, useContext, useLayoutEffect, useState } from 'react'
import type { Command, Slide, State } from '../protocol'
import { stageHost } from './StageMonitors'

export const protectionHint = uiText("Сначала выключите режим служения в меню «Служение».")
const key = 'efir-service-mode'

// Только это окно оператора. Перезагрузка страницы не должна случайно снять защиту.
export function useServiceMode() {
  const [active, setActive] = useState(() => {
    try { return sessionStorage.getItem(key) === 'on' }
    catch { return false }
  })
  const [temporary, setTemporary] = useState(false)
  useLayoutEffect(() => {
    stageHost?.postMessage(active ? 'service-mode:on' : 'service-mode:off')
  }, [active])
  function change(value: boolean) {
    setActive(value)
    try {
      sessionStorage.setItem(key, value ? 'on' : 'off')
      setTemporary(false)
    } catch { setTemporary(true) }
  }
  return { active, change, temporary }
}

export const ServiceMode = createContext<ReturnType<typeof useServiceMode> | null>(null)
export function useProtected() {
  return useContext(ServiceMode)?.active ?? false
}

export function removesSlides(before: Slide[], after: Slide[]) {
  const remaining = new Set(after.map(slide => slide.id))
  return before.some(slide => !remaining.has(slide.id))
}

// Проверяем и общие команды, и косвенные пути через редактор. Очистка слоя
// показа не удаляет оригинал, затемнение и удержание доступны всегда.
export function blockedInService(cmd: Command, state: State) {
  switch (cmd.action) {
    case 'screen':
    case 'arm':
    case 'remove':
    case 'delete_macro':
      return true
    case 'timer_control':
      return cmd.operation === 'delete'
    case 'prop_edit':
      return cmd.operation.kind === 'delete' || cmd.operation.kind === 'delete_collection'
    case 'stage_edit':
      return ['switch', 'create', 'remove', 'delete'].includes(cmd.operation.kind)
    case 'editor_take':
      return !state.armed || !state.outputs[cmd.surface].enabled
    case 'library':
      if (cmd.operation.kind === 'catalog_add' && cmd.operation.update_setlist) return true
      if (cmd.operation.kind === 'edit_items') {
        const remaining = new Set(cmd.operation.rows)
        return state.library?.items.some(item => !remaining.has(item.id)) ?? true
      }
      if ('replace' in cmd.operation && cmd.operation.replace) return true
      return ['delete_plan_folder', 'delete_plan', 'delete_folder', 'delete_presentation', 'remove_plan_item', 'transfer_item', 'restore_version', 'restore_presentation']
        .includes(cmd.operation.kind)
    case 'save_deck':
      return removesSlides(cmd.before, cmd.slides)
    default:
      return false
  }
}
