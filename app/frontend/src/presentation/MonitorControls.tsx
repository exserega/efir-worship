import { closingQuote, numberSign, uiText } from '../i18n.ts'
import { DockMenu } from './DockMenu'
import { ArrowRight, ChevronDown, Image, Snowflake, Square } from 'lucide-react'
import { useCompactNames } from '../screens/OutputNames'
import { surfaces, type Material, type Output, type ShowLayers, type Slide, type State, type Surface } from '../protocol'
import { stageShowsSlide, visibleSlide } from '../display/frame'
import type { MonitorMode } from './OutputDock'
import './monitor-controls.css'

interface Props {
  menuRef: React.RefObject<HTMLDivElement | null>
  verseControls: boolean
  state: State
  connected: boolean
  output: Output
  target: string
  selectTarget: (id: string) => void
  mode: MonitorMode
  selectMode: (mode: MonitorMode) => void
  slide?: Slide
  material?: Material | null
  source?: Material | null
  layers?: ShowLayers
  prepared: Material | null
  mediaName?: string
  enabled: boolean
  canPublish: boolean
  active: Output[]
  publish: () => void
  clearHall: () => void
  toggle: (action: 'black' | 'freeze') => void
  clearToLogo: () => void
  logo: boolean
  logoKeySlide?: string
}

function caption({ state, mode, source, material, slide, output, target, layers, mediaName, connected }: Props) {
  if (!connected && mode !== 'draft') return uiText("Нет связи · последний кадр")
  const actual = mode === 'live'
  if (actual && (!state.armed || output.enabled === false)) return uiText("Выход выключен")
  if (actual && output.black) return uiText("Затемнение")
  const route = actual ? output : state.program
  const held = actual && route.frozen
  const prefix = held ? uiText("Удержание · ") : ''
  const surface = surfaces.find(id => id === target) ?? 'stage'
  if (surface === 'stage' && !stageShowsSlide(layers)) {
    return prefix + (layers?.template ? layers.hidden ? uiText("Сцена очищена") : layers.template.name : uiText("Таймер сцены"))
  }
  const view = source?.view
  if (source && !material && view) {
    if (view.destination === 'stage') {
      const enabled = state.armed && (state.outputs.stage.enabled || state.stages?.some(s => s.output.enabled))
      return prefix + (enabled ? uiText("Только сцена") : uiText("Только сцена · выключена"))
    }
    if (view.destination === 'obs') return prefix + (state.armed && state.outputs.obs.enabled ? uiText("Только OBS") : uiText("Только OBS · выключен"))
    if (view.audience === 'media') return prefix + uiText("В зале только фон")
    if (view.destination === 'audience') return prefix + uiText("Только зал")
  }
  if (!material) {
    const name = mediaName ?? layers?.timers?.[surface]?.name ?? layers?.template?.name
    if (name) return prefix + name
    if (surface === 'stage' && layers?.stage_note) return prefix + uiText("Подсказка сцене")
    if (surface !== 'stage' && layers?.message) return prefix + uiText("Сообщение")
    if (surface !== 'stage' && (layers?.prop || layers?.props?.some(c => c.prop.targets.includes(surface)))) return prefix + uiText("Оверлей")
    return prefix + (actual ? uiText("Выход пуст") : uiText("Нет материала"))
  }
  const id = held ? route.held_base_id : route.overlay ? null : route.base_id
  const owner = held ? route.held_presentation_id : route.base_presentation_id
  const local = !owner || owner === state.library?.presentation_id
  const current = mode === 'draft' ? slide : local && id ? state.plan.find(s => s.id === id) : null
  const info = current ? numberSign + (state.plan.indexOf(current) + 1) + ' · ' + current.section : ''
  return prefix + [info, material.reference || material.title].filter(Boolean).join(' · ')
}

export function OutputWarning({ outputs, enabled, toggle }: {
  outputs: Output[]; enabled: boolean; toggle: Props['toggle']
}) {
  const black = outputs.some(o => o.black)
  const held = outputs.some(o => o.frozen)
  if (!black && !held) return null
  const all = outputs.every(o => black ? o.black : o.frozen)
  const label = black ? uiText("Затемнение") : uiText("Удержание")
  return <div className="monitor-warning">
    <span role="status">{label}{!all && uiText(" части выходов")}</span>
    {all && <button type="button" disabled={!enabled} onClick={() => toggle(black ? 'black' : 'freeze')}>
      {black ? uiText("Снять затемнение") : uiText("Снять удержание")}
    </button>}
  </div>
}

const modes = { draft: uiText("Подготовка"), program: uiText("Программа"), live: uiText("На выходе") }

export function MonitorControls(props: Props) {
  const { state, target, mode, selectMode, selectTarget, active, enabled, canPublish, toggle, output } = props
  const names = useCompactNames()
  const label = caption(props)
  const black = active.length > 0 && active.every(o => o.black)
  const frozen = active.length > 0 && active.every(o => o.frozen)
  const slideNumber = props.slide && state.plan.indexOf(props.slide) + 1
  const hall = mode === 'live' && target === 'audience' && !output.frozen && visibleSlide(state, 'audience')
  const clear = state.advance_ms ? uiText("Остановить автопереход и снять слайд в зале") : uiText("Снять в зале")
  return <div className="monitor-controls" data-connected={props.connected}>
    <div className="monitor-caption">
      <label className="monitor-select">
        <select aria-label={uiText("Просматриваемый выход")} value={target} onChange={e => selectTarget(e.target.value)}
          title={state.stages?.find(s => s.id === target)?.name ?? names[target as Surface]}>
          {surfaces.map(key => <option key={key} value={key}>{names[key]}</option>)}
          {state.stages?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select><ChevronDown size={14}/>
      </label>
      <strong title={label}>{label}</strong>
      {mode === 'draft' && props.prepared && !props.verseControls && <button type="button" className="draft-take"
        aria-label={slideNumber ? uiText('Показать ', 'slide') + numberSign + slideNumber : uiText("Показать подготовленный стих")}
        title={uiText("Показать в программе · ") + (props.prepared.reference || props.prepared.title)}
        disabled={!canPublish} onClick={props.publish}><ArrowRight size={15}/><span>{uiText("Показать")}</span></button>}
      {hall && props.connected && <button type="button" className="clear-hall" title={clear}
        disabled={!enabled} aria-label={clear} onClick={props.clearHall}>
        <Square size={12}/><span>{state.advance_ms ? uiText("Стоп и снять в зале") : clear}</span>
      </button>}
      <DockMenu menuRef={props.menuRef} label={uiText("Режим и команды показа")} title={modes[mode] + uiText(" · Режим и команды показа")}
        trigger={<>{mode === 'draft' ? uiText("Предпросмотр") : modes[mode]}<ChevronDown size={13}/></>} active={mode !== 'program'}>
        <div className="monitor-sources" role="group" aria-label={uiText("Режим монитора")}>
          {(Object.keys(modes) as MonitorMode[]).map(key =>
            <button type="button" key={key} aria-pressed={key === mode} onClick={() => selectMode(key)}>
              {modes[key]}
            </button>)}
        </div>
        <div role="group" aria-label={uiText("Быстрые команды показа")} className="monitor-actions">
          <button type="button" className="take-prepared" onClick={props.publish} disabled={!canPublish}
            title={props.prepared ? uiText("Показать в программе · ") + (props.prepared.reference || props.prepared.title) : uiText("Выберите материал")}>
            <ArrowRight size={14}/>{uiText("Показать")}{slideNumber ? ' ' + numberSign + slideNumber : props.prepared ? uiText(" стих") : ''}
          </button>
          <button type="button" aria-label={uiText("Затемнить")} aria-pressed={black} disabled={!enabled || !active.length} title={uiText("Затемнить все выходы · B")}
            onClick={() => toggle('black')}><Square size={13}/>{uiText("Затемнить")}<kbd className="shortcut-key">B</kbd></button>
          <button type="button" aria-label={uiText("Удержать")} aria-pressed={frozen} disabled={!enabled || !active.length} title={uiText("Удержать все выходы · F")}
            onClick={() => toggle('freeze')}><Snowflake size={14}/>{uiText("Удержать")}<kbd className="shortcut-key">F</kbd></button>
          <button type="button" aria-label={uiText("Снять до логотипа")} disabled={!enabled || !active.length}
            title={props.logoKeySlide ? uiText("Клавиша L занята слайдом «") + props.logoKeySlide + closingQuote + ' · L'
              : props.logo ? uiText("Снять всё и показать логотип · L") : uiText("Логотип не выбран — экраны станут пустыми · L")}
            onClick={props.clearToLogo}><Image size={14}/>{uiText("Логотип")}<kbd className="shortcut-key">L</kbd></button>
        </div>
      </DockMenu>
    </div>
  </div>
}
