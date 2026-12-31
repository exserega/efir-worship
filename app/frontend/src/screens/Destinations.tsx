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
  onNotice: (message: string) => void
  embedded?: boolean
}

export function Destinations({ state, enabled, targets, command, onScreen, onNotice, embedded }: Props) {
  const locked = useProtected()
  return <section className="destinations" id={embedded ? undefined : "presentation-outputs"} tabIndex={-1} aria-label="Выходы">
    <h3>Куда показывать</h3>
    {locked && <p>Выходы защищены. {protectionHint}</p>}
    {surfaces.map((target) => {
      const output = state.outputs[target]
      const description = !targets.includes(target) ? 'Выключен' : output.black ? 'Затемнён' : output.frozen ? 'Удержан' : state.armed && (output.base || output.overlay || output.media) ? 'Показ' : 'Ожидание'
      return <div className="destination" key={target}>
        <label><input type="checkbox" checked={targets.includes(target)} disabled={!enabled || locked} onChange={() => onScreen(target)} /><strong>{surfaceNames[target]}</strong><span>{description}</span></label>
        {target === 'obs' && <button className="icon-button" type="button" aria-label="Копировать адрес OBS"
          onClick={async () => {
            try { await navigator.clipboard.writeText(new URL('/display/obs', location.href).href); onNotice('Адрес OBS скопирован.') }
            catch { onNotice('Адрес OBS: ' + new URL('/display/obs', location.href).href) }
          }}><Copy size={16} /></button>}
        {(!locked || target === 'obs') && <a className="icon-button" href={'/display/' + target} target="_blank" rel="noreferrer"
          aria-label={'Открыть выход «' + surfaceNames[target] + '»'}><ExternalLink size={16} /></a>}
      </div>
    })}
    {state.stages?.map(s => <div className="destination" key={s.id}>
      <label><input type="checkbox" checked={Boolean(state.armed && s.output.enabled)} disabled={!enabled || locked}
        onChange={() => void command({action:'stage_edit', operation:{kind:'switch',screen:s.id,value:!s.output.enabled}})}/>
        <strong>{s.name}</strong><span>Сцена</span></label>
      {!locked && <a href={stageUrl(s.id)} target="_blank" rel="noreferrer" className="icon-button" aria-label={'Открыть экран «' + s.name + '»'}><ExternalLink size={16}/></a>}
    </div>)}
  </section>
}
