import { uiText } from '../i18n.ts'
import { useProtected } from '../presentation/serviceGuard'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { Command, State, Surface } from '../protocol'
import { StageStudio } from '../stage/StageStudio'
import { stageUrl } from '../stage/types'
import { BrowserOutputs } from '../screens/BrowserOutputs'
import { ScreenSetup } from '../screens/ScreenSetup'
import { audience, type Displays } from '../screens/outputs'
import { PageHead } from './ui'

type Props = {
  state: State
  enabled: boolean
  error: string
  command: (cmd: Command) => Promise<boolean>
  displays?: Displays | null
  targets: Surface[]
  onScreen: (surface: Surface) => void
}

export function ScreenSettings({ state, enabled, error, command, displays, targets, onScreen }: Props) {
  const [route, edit] = useState('')
  const [notice, report] = useState('')
  const outputs = <BrowserOutputs state={state} enabled={enabled} targets={targets}
    onScreen={onScreen} command={command} onNotice={report}/>
  if (useProtected()) return <div className="pref-virtual">
    <PageHead title={uiText("Экраны")}/>
    {outputs}
    {notice && <p className="pref-note-line" role="status">{notice}</p>}
  </div>
  if (!displays?.slots || displays.rehearsal !== false) return <div className="pref-virtual">
    <PageHead title={displays?.rehearsal ? uiText("Экраны · репетиция") : uiText("Экраны")}/>
    <p className="pref-banner" role="status">{displays?.rehearsal
      ? uiText("В режиме репетиции физические мониторы скрыты. Для работы с ними откройте «Эфир — пульт оператора» и выберите «Экраны → Настроить экраны…» (Ctrl+Alt+1).")
      : uiText("Назначение физических мониторов доступно в пульте Windows. Здесь выходы открываются в окнах браузера.")}</p>
    {outputs}
    {error && <p className="pref-banner" role="alert">{error}</p>}
    {notice && <p className="pref-note-line" role="status">{notice}</p>}
  </div>

  const extra = state.stages?.find(s => stageUrl(s.id) === route)
  const layers = extra ? extra.output.layers : state.program.layers
  return <>
    <ScreenSetup embedded state={state} displays={displays} initial={audience} enabled={enabled}
      error={error} command={command} layouts={edit}/>
    {route && (route === stageUrl() || extra) && createPortal(
      <StageStudio backLabel={uiText("К настройкам")} templates={state.stage_templates ?? []} assigned={layers?.template}
        screen={extra?.id} screenName={extra?.name ?? uiText("Основная сцена")} enabled={enabled}
        error={error} send={operation => command({action:'stage_edit',operation})} close={() => edit('')}
        content={{material:state.program.overlay ?? state.program.base, next:state.program.base_next,
          layers:{...layers!,stage_note:state.program.layers?.stage_note ?? ''}}}/>, document.body)}
  </>
}
