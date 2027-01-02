import { closingQuote, uiText } from '../i18n.ts'
import { Fragment, type ReactNode } from 'react'
import { Copy, ExternalLink, Lock } from 'lucide-react'
import { surfaceNames, surfaces, type Command, type State, type Surface } from '../protocol'
import { protectionHint, useProtected } from '../presentation/serviceGuard'
import { stageUrl } from '../stage/types'
import { Group, IconButton, Pill, Row, Switch, type Tone } from '../settings/ui'
import { OutputName } from './OutputNames'

type Props = {
  shape?: ReactNode
  stream?: ReactNode
  state: State; enabled: boolean; targets: Surface[]; command: (payload: Command) => Promise<boolean>
  onScreen: (surface: Surface) => void; onOpen?: (surface: Surface) => void; onNotice: (message: string) => void
}

const roles = { audience: 'audience', stage: 'stage', obs: 'obs' } as const

/** Выходы без назначения мониторов: браузер, репетиция и режим служения. */
export function BrowserOutputs({ state, enabled, targets, command, onScreen, onOpen, onNotice, shape, stream }: Props) {
  const locked = useProtected()
  function describe(target: Surface): [Tone, string] {
    const output = state.outputs[target]
    if (!targets.includes(target)) return ['off', uiText("Выключен")]
    if (output.black) return ['warn', uiText("Затемнён")]
    if (output.frozen) return ['warn', uiText("Удержан")]
    return state.armed && (output.base || output.overlay || output.media) ? ['ok', uiText("Показ")] : ['ok', uiText("Включён")]
  }
  async function copy(url: string) {
    try { await navigator.clipboard.writeText(url); onNotice(uiText("Адрес OBS скопирован.")) }
    catch { onNotice(uiText("Адрес OBS: ") + url) }
  }
  return <Group title={uiText("Выходы")} id="screens.outputs">
    {locked && <Row name="screens.locked" lead={<Lock size={15} aria-hidden="true"/>} label={uiText("Выходы защищены")}
      detail={protectionHint}/>}
    {surfaces.map(target => {
      const [tone, status] = describe(target)
      const address = new URL('/display/' + target, location.href).href
      return <Fragment key={target}><Row name={'screens.' + target} lead={<span className="pref-dot" data-role={roles[target]}/>}
        detail={uiText("Окно браузера · /display/") + target}
        label={<span className="screen-name">{surfaceNames[target]}
          {target !== 'obs' && <OutputName id={target}/>}</span>}>
        <Pill tone={tone}>{status}</Pill>
        {target === 'obs' && <IconButton label={uiText("Копировать адрес OBS")} onClick={() => void copy(address)}>
          <Copy size={15} aria-hidden="true"/></IconButton>}
        {(!locked || target === 'obs') && <a className="pref-ghost pref-ghost-text pref-window" href={'/display/' + target} target="_blank"
          rel="noreferrer" onClick={onOpen && target !== 'obs' ? event => { event.preventDefault(); onOpen(target) } : undefined}
          aria-label={uiText("Открыть выход «") + surfaceNames[target] + closingQuote} title={uiText("Открыть в новом окне")}>
          <ExternalLink size={15} aria-hidden="true"/>{uiText("Открыть окно")}</a>}
        <Switch label={uiText("Выход «") + surfaceNames[target] + closingQuote} checked={targets.includes(target)}
          disabled={!enabled || locked} onChange={() => onScreen(target)}/>
      </Row>{target === 'audience' && shape}{target === 'obs' && stream}</Fragment>
    })}
    {state.stages?.map(s => {
      const on = Boolean(state.armed && s.output.enabled)
      return <Row key={s.id} name={'screens.' + s.id} lead={<span className="pref-dot" data-role="stage"/>}
        label={s.name} detail={uiText("Дополнительный экран сцены")}>
        <Pill tone={on ? 'ok' : 'off'}>{on ? uiText("Включён") : uiText("Выключен")}</Pill>
        {!locked && <a className="pref-ghost pref-ghost-text pref-window" href={stageUrl(s.id)} target="_blank" rel="noreferrer"
          aria-label={uiText("Открыть экран «") + s.name + closingQuote} title={uiText("Открыть в новом окне")}><ExternalLink size={15} aria-hidden="true"/>{uiText("Открыть окно")}</a>}
        <Switch label={uiText("Выход «") + s.name + closingQuote} checked={on} disabled={!enabled || locked}
          onChange={() => void command({ action: 'stage_edit', operation: { kind: 'switch', screen: s.id, value: !s.output.enabled } })}/>
      </Row>
    })}
  </Group>
}
