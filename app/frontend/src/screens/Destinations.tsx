import { closingQuote, uiText } from '../i18n.ts'
import { Copy, ExternalLink } from 'lucide-react'
import { surfaceNames, surfaces, type Surface, type State, type Command } from '../protocol'
import { protectionHint, useProtected } from '../presentation/serviceGuard'
import { stageUrl } from '../stage/types'

interface Props {
  state: State
  enabled: boolean
  targets: Surface[]
  command: (payload: Command) => Promise<boolean>
  onScreen: (surface: Surface) => void
  onOpen?: (surface: Surface) => void
  onNotice: (message: string) => void
  embedded?: boolean
}

export function Destinations({ state, enabled, targets, command, onScreen, onOpen, onNotice, embedded }: Props) {
  const locked = useProtected()
  return <section className="destinations" id={embedded ? undefined : "presentation-outputs"} tabIndex={-1} aria-label={uiText("Выходы")}>
    <h3>{uiText("Куда показывать")}</h3>
    {locked && <p>{uiText("Выходы защищены. ")}{protectionHint}</p>}
    {surfaces.map((target) => {
      const output = state.outputs[target]
      const description = !targets.includes(target) ? uiText("Выключен") : output.black ? uiText("Затемнён") : output.frozen ? uiText("Удержан") : state.armed && (output.base || output.overlay || output.media) ? uiText("Показ") : uiText("Ожидание")
      return <div className="destination" key={target}>
        <label><input type="checkbox" checked={targets.includes(target)} disabled={!enabled || locked} onChange={() => onScreen(target)} /><strong>{surfaceNames[target]}</strong><span>{description}</span></label>
        {target === 'obs' && <button className="icon-button" type="button" aria-label={uiText("Копировать адрес OBS")}
          onClick={async () => {
            try { await navigator.clipboard.writeText(new URL('/display/obs', location.href).href); onNotice(uiText("Адрес OBS скопирован.")) }
            catch { onNotice(uiText("Адрес OBS: ") + new URL('/display/obs', location.href).href) }
          }}><Copy size={16} /></button>}
        {(!locked || target === 'obs') && <a className="button" href={'/display/' + target} target="_blank" rel="noreferrer"
          onClick={onOpen && target !== 'obs' ? event => { event.preventDefault(); onOpen(target) } : undefined}
          aria-label={uiText("Открыть выход «") + surfaceNames[target] + closingQuote}><ExternalLink size={16} />{uiText("Открыть окно")}</a>}
      </div>
    })}
    {state.stages?.map(s => <div className="destination" key={s.id}>
      <label><input type="checkbox" checked={Boolean(state.armed && s.output.enabled)} disabled={!enabled || locked}
        onChange={() => void command({action:'stage_edit', operation:{kind:'switch',screen:s.id,value:!s.output.enabled}})}/>
        <strong>{s.name}</strong><span>{uiText("Сцена")}</span></label>
      {!locked && <a href={stageUrl(s.id)} target="_blank" rel="noreferrer" className="button" aria-label={uiText("Открыть экран «") + s.name + closingQuote}><ExternalLink size={16}/>{uiText("Открыть окно")}</a>}
    </div>)}
  </section>
}
