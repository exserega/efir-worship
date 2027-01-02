import { closingQuote, uiText } from '../i18n.ts'
import { BookOpen, Image, Layers3, Music2, Presentation, Send, Timer, Type } from 'lucide-react'
import { surfaceNames, surfaces, type Command, type State } from '../protocol'

interface Props {
  state: State
  enabled: boolean
  hidden: string[]
  playing: boolean
  timerTargets: string[]
  stopMusic: () => void
  openTimers: () => void
  command: (payload: Command) => Promise<boolean>
  clearLayer: (action: 'clear_slide' | 'background' | 'dismiss') => Promise<void>
}

export function timerDestinations(state: State) {
  const names = surfaces.flatMap(surface =>
    state.program.layers?.timers?.[surface] || state.outputs[surface].layers?.timers?.[surface]
      ? [surfaceNames[surface]] : [])
  const stages = state.stages?.filter(s => s.output.layers?.timers?.stage) ?? []
  return [...names, ...stages.map(s => s.name)]
}

function ExtraLayers({ state, enabled, hidden, command }: Pick<Props, 'state' | 'enabled' | 'hidden' | 'command'>) {
  const layers = state.program.layers
  const items = [
    { id: 'stage_note', label: uiText("Снять слой «Подсказка сцене»"), Icon: Presentation, active: !!layers?.stage_note },
    { id: 'props', label: uiText("Снять все оверлеи"), Icon: Layers3, active: !!(layers?.prop || layers?.props?.length) },
    { id: 'message', label: uiText("Снять слой «Сообщение»"), Icon: Send, active: !!layers?.message },
  ] as const
  // Сообщение занимает свободную кнопку, не сдвигая активную подсказку или оверлеи.
  const message = items[2]
  const slots = items.slice(0, 2).filter(item => item.active || !hidden.includes(item.id))
  if (slots.length < 2) {
    if (message.active || !hidden.includes(message.id)) slots.push(message)
  } else if (message.active) {
    if (!slots[1].active) slots[1] = message
    else if (!slots[0].active) slots[0] = message
    else slots.push(message)
  }
  return slots.map(({ id, label, Icon, active }) =>
    <button key={id} type="button" aria-label={label} title={label} data-active={active}
      disabled={!enabled || !active} onClick={() => void command(id === 'props'
        ? { action: 'show_prop', asset_id: null }
        : { action: 'show_note', layer: id, text: '' })}>
      <Icon/>
    </button>)
}

export function LayerRail({ state, enabled, hidden, playing, stopMusic, timerTargets, openTimers, command, clearLayer }: Props) {
  const { program } = state
  const assigned = timerTargets.length > 0
  const timerTitle = assigned
    ? uiText("Снять таймеры со всех выходов · ") + timerTargets.join(', ') + uiText(". Отсчёт продолжится")
    : uiText("Открыть таймеры и выбрать выход")
  return <nav className="monitor-tool-rail layer-clears" aria-label={uiText("Снять слой из программы")}>
    <button type="button" title={uiText("Остановить музыку")} aria-label={uiText("Остановить музыку")} data-active={playing}
      disabled={!playing} onClick={stopMusic}><Music2/></button>
    {([{ name: uiText("Стих"), action: 'dismiss', active: program.overlay, Icon: BookOpen },
      { name: uiText("Слайд"), action: 'clear_slide', active: program.base, Icon: Type },
      { name: uiText("Мультимедиа"), action: 'background', active: program.media, Icon: Image }] as const)
      .map(({ name, action, active, Icon }) => <button key={action} type="button" aria-label={uiText("Снять слой «") + name + closingQuote}
        title={active ? uiText("Снять слой «") + name + uiText("» из программы и подключённых выходов") : uiText("Слой «") + name + uiText("» пуст")}
        data-active={Boolean(active)} disabled={!enabled || !active} onClick={() => void clearLayer(action)}>
        <Icon/>
      </button>)}
    <button type="button" aria-label={assigned ? uiText("Снять слой «Таймер»") : uiText("Открыть таймеры")}
      aria-description={timerTitle} title={timerTitle} data-active={assigned} disabled={!enabled}
      onClick={() => assigned ? void command({ action: 'clear_timers' }) : openTimers()}>
      <Timer/>
    </button>
    <ExtraLayers state={state} enabled={enabled} hidden={hidden} command={command}/>
  </nav>
}
