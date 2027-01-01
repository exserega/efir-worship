import { uiText } from '../i18n.ts'
import { protectionHint, useProtected } from './serviceGuard'
import { ToolbarIcon } from './ToolbarIcon'
import { surfaces, surfaceNames, type State, type Surface } from '../protocol'
import { useOutputNames } from '../screens/OutputNames'

type Props = {
  state: State
  targets: Surface[]
  physical: boolean
  connected: boolean
  enabled: boolean
  warning: (id: Surface) => string
  labels?: Record<string, string>
  toggle: (id: Surface) => void
}

export function QuickOutputs({ state, targets, physical, connected, enabled, labels, warning, toggle }: Props) {
  const names = useOutputNames()
  const locked = useProtected()
  return <div className="quick-outputs" data-protected={locked} role="group" aria-label={uiText("Управление выходами")}>
    {surfaces.map(id => {
      const active = targets.includes(id)
      if (id === 'obs' && !active) return null
      const output = state.outputs[id]
      const problem = !connected ? uiText("Нет связи") : warning(id)
      const live = physical && id !== 'obs' && active && !problem && !output.black && !output.frozen
      const status = problem || (!active ? uiText("Выключен") : output.black ? uiText("Затемнён")
        : output.frozen ? uiText("Удержание") : live ? uiText("В эфире") : uiText("Включён"))
      const detail = problem || labels?.['/display/' + id] || status
      return <button key={id} type="button" aria-pressed={active && connected}
        aria-label={names[id]} aria-description={status} data-warning={!!problem}
        data-live={live} disabled={!enabled || locked} title={locked ? status + ' · ' + protectionHint : (active ? uiText("Выключить ") : uiText("Включить ")) +
          surfaceNames[id] + ' · ' + detail} onClick={() => toggle(id)}>
        <ToolbarIcon name={id} status={status}/><span className="output-caption">{names[id]}</span>
      </button>
    })}
  </div>
}
