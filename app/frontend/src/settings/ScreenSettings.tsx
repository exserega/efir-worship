import { uiText } from '../i18n.ts'
import { useProtected } from '../presentation/serviceGuard'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { defaultPreferences, type Command, type Preferences, type State, type Surface } from '../protocol'
import { StageStudio } from '../stage/StageStudio'
import { stageUrl } from '../stage/types'
import { BrowserOutputs } from '../screens/BrowserOutputs'
import { ScreenSetup } from '../screens/ScreenSetup'
import { audience, type Displays } from '../screens/outputs'
import { PageHead, Row, Switch, labelId } from './ui'

type Props = {
  state: State
  enabled: boolean
  error: string
  command: (cmd: Command) => Promise<boolean>
  displays?: Displays | null
  targets: Surface[]
  onScreen: (surface: Surface) => void
  onOpen?: (surface: Surface) => void
}

export function ScreenSettings({ state, enabled, error, command, displays, targets, onScreen, onOpen }: Props) {
  const [route, edit] = useState('')
  const [notice, report] = useState('')
  const locked = useProtected()
  const prefs = state.preferences ?? defaultPreferences
  const shape = <Row id="screens.shape">
    <select aria-labelledby={labelId('screens.shape')} disabled={!enabled || locked}
      value={prefs.audience_shape ?? defaultPreferences.audience_shape}
      onChange={e => void command({action:'save_preferences',
        preferences:{...prefs,audience_shape:e.target.value as Preferences['audience_shape']}})}>
      <option value="16:9">{uiText("16:9 · проектор или телевизор")}</option>
      <option value="16:10">{uiText("16:10 · проектор")}</option>
      <option value="4:3">{uiText("4:3 · старый проектор")}</option>
      <option value="8:3">{uiText("8:3 · широкий LED-экран")}</option>
    </select>
  </Row>
  const stream = <Row id="screens.stream" detail={prefs.obs_background ? uiText("Фон закрывает камеру") : uiText("За словами видна камера")}>
    <Switch labelledBy={labelId('screens.stream')} checked={!!prefs.obs_background} disabled={!enabled || locked}
      onChange={value => void command({action:'save_preferences', preferences:{...prefs,obs_background:value}})}/>
  </Row>
  const outputs = <BrowserOutputs state={state} enabled={enabled} targets={targets} shape={shape} stream={stream}
    onScreen={onScreen} onOpen={onOpen} command={command} onNotice={report}/>
  if (locked) return <div className="pref-virtual">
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
    <ScreenSetup embedded state={state} displays={displays} initial={audience} enabled={enabled} shape={shape}
      stream={stream} error={error} command={command} layouts={edit}/>
    {route && (route === stageUrl() || extra) && createPortal(
      <StageStudio backLabel={uiText("К настройкам")} templates={state.stage_templates ?? []} assigned={layers?.template}
        screen={extra?.id} screenName={extra?.name ?? uiText("Основная сцена")} enabled={enabled}
        error={error} send={operation => command({action:'stage_edit',operation})} close={() => edit('')}
        content={{material:state.program.overlay ?? state.program.base, next:state.program.base_next,
          layers:{...layers!,stage_note:state.program.layers?.stage_note ?? ''}}}/>, document.body)}
  </>
}
