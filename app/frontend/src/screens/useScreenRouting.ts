import { uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import type { Command, State, Surface } from '../protocol'
import type { DockPane } from '../presentation/OutputDock'
import { audience, labels, screenCommand } from './outputs'
import { stageHost, useStageMonitors } from '../presentation/StageMonitors'
import { stageUrl } from '../stage/types'

export function useScreenRouting(
  state: State | null | undefined, connected: boolean, targets: Surface[],
  setMessage: (text: string) => void, setDockPane: (pane: DockPane) => void, protectedMode: boolean,
) {
  const [studioRequest, requestStudio] = useState<{ route?: string }>()
  const displays = useStageMonitors()
  const physical = !!stageHost && displays?.rehearsal === false && !!displays.slots
  const [setup, configure] = useState('')
  const stageIds = state?.stages?.map(s => s.id).join(',') ?? ''
  useEffect(() => {
    if (physical && connected && state) screenCommand('sync',{ stages:stageIds ? stageIds.split(',') : [] })
  }, [physical, connected, stageIds, state?.epoch])

  function openScreens(tab = audience) {
    setMessage('')
    if (physical && !protectedMode) configure(tab)
    else {
      setDockPane('outputs')
      requestAnimationFrame(() => document.getElementById('presentation-outputs')?.focus())
    }
  }

  function openLayouts(route?: string) {
    configure('')
    setDockPane('stage')
    requestStudio({route})
  }

  function warning(target: Surface) {
    if (!physical || target === 'obs' || !targets.includes(target)) return ''
    if (!connected) return uiText("Нет связи с сервером")
    const slots = displays?.slots?.filter(s => s.route === '/display/'+target) ?? []
    if (!slots.length) return uiText("Монитор не назначен")
    const unavailable = slots.find(s => s.status !== 'live')
    return unavailable ? unavailable.status === 'ready' ? uiText("Ожидание кадра") : labels[unavailable.status] : ''
  }

  function available(payload: Command) {
    if (stageHost && !displays && (payload.action === 'screen' || payload.action === 'stage_edit' || payload.action === 'editor_take')) {
      setMessage(uiText("Получаем список мониторов Windows…"))
      stageHost.postMessage('stage-monitor')
      return false
    }
    if (physical) {
      const route = payload.action === 'editor_take' ? '/display/' + payload.surface
        : payload.action === 'screen' && payload.surface !== 'obs' && payload.value ? '/display/'+payload.surface
        : payload.action === 'stage_edit' && payload.operation.kind === 'switch' && payload.operation.value
          ? stageUrl(payload.operation.screen) : ''
      if (route && !displays?.slots?.some(s => s.route === route && ['ready','live'].includes(s.status))) {
        if (payload.action === 'editor_take') setMessage(uiText("Проверьте назначение монитора в настройках экранов."))
        else openScreens(route)
        return false
      }
    }
    return true
  }

  return { displays, physical, setup, configure, openScreens, openLayouts, available, warning, studioRequest, requestStudio }
}
