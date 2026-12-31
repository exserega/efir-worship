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
  if (!connected && mode !== 'draft') return 'Нет связи · последний кадр'
  const actual = mode === 'live'
  if (actual && (!state.armed || output.enabled === false)) return 'Выход выключен'
  if (actual && output.black) return 'Затемнение'
  const route = actual ? output : state.program
  const held = actual && route.frozen
  const prefix = held ? 'Удержание · ' : ''
  const surface = surfaces.find(id => id === target) ?? 'stage'
  if (surface === 'stage' && !stageShowsSlide(layers)) {
    return prefix + (layers?.template ? layers.hidden ? 'Сцена очищена' : layers.template.name : 'Таймер сцены')
  }
  const view = source?.view
  if (source && !material && view) {
    if (view.destination === 'stage') {
      const enabled = state.armed && (state.outputs.stage.enabled || state.stages?.some(s => s.output.enabled))
      return prefix + (enabled ? 'Только сцена' : 'Только сцена · выключена')
    }
    if (view.destination === 'obs') return prefix + (state.armed && state.outputs.obs.enabled ? 'Только OBS' : 'Только OBS · выключен')
    if (view.audience === 'media') return prefix + 'В зале только фон'
    if (view.destination === 'audience') return prefix + 'Только зал'
  }
  if (!material) {
    const name = mediaName ?? layers?.timers?.[surface]?.name ?? layers?.template?.name
    if (name) return prefix + name
    if (surface === 'stage' && layers?.stage_note) return prefix + 'Подсказка сцене'
    if (surface !== 'stage' && layers?.message) return prefix + 'Сообщение'
    if (surface !== 'stage' && (layers?.prop || layers?.props?.some(c => c.prop.targets.includes(surface)))) return prefix + 'Оверлей'
    return prefix + (actual ? 'Выход пуст' : 'Нет материала')
  }
  const id = held ? route.held_base_id : route.overlay ? null : route.base_id
  const owner = held ? route.held_presentation_id : route.base_presentation_id
  const local = !owner || owner === state.library?.presentation_id
  const current = mode === 'draft' ? slide : local && id ? state.plan.find(s => s.id === id) : null
  const info = current ? '№' + (state.plan.indexOf(current) + 1) + ' · ' + current.section : ''
  return prefix + [info, material.reference || material.title].filter(Boolean).join(' · ')
}

export function OutputWarning({ outputs, enabled, toggle }: {
  outputs: Output[]; enabled: boolean; toggle: Props['toggle']
}) {
  const black = outputs.some(o => o.black)
  const held = outputs.some(o => o.frozen)
  if (!black && !held) return null
  const all = outputs.every(o => black ? o.black : o.frozen)
  const label = black ? 'Затемнение' : 'Удержание'
  return <div className="monitor-warning">
    <span role="status">{label}{!all && ' части выходов'}</span>
    {all && <button type="button" disabled={!enabled} onClick={() => toggle(black ? 'black' : 'freeze')}>
      {black ? 'Снять затемнение' : 'Снять удержание'}
    </button>}
  </div>
}

const modes = { draft: 'Подготовка', program: 'Программа', live: 'На выходе' }

export function MonitorControls(props: Props) {
  const { state, target, mode, selectMode, selectTarget, active, enabled, canPublish, toggle, output } = props
  const names = useCompactNames()
  const label = caption(props)
  const black = active.length > 0 && active.every(o => o.black)
  const frozen = active.length > 0 && active.every(o => o.frozen)
  const slideNumber = props.slide && state.plan.indexOf(props.slide) + 1
  const hall = mode === 'live' && target === 'audience' && !output.frozen && visibleSlide(state, 'audience')
  const clear = state.advance_ms ? 'Остановить автопереход и снять слайд в зале' : 'Снять в зале'
  return <div className="monitor-controls" data-connected={props.connected}>
    <div className="monitor-caption">
      <label className="monitor-select">
        <select aria-label="Просматриваемый выход" value={target} onChange={e => selectTarget(e.target.value)}
          title={state.stages?.find(s => s.id === target)?.name ?? names[target as Surface]}>
          {surfaces.map(key => <option key={key} value={key}>{names[key]}</option>)}
          {state.stages?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select><ChevronDown size={14}/>
      </label>
      <strong title={label}>{label}</strong>
      {mode === 'draft' && props.prepared && !props.verseControls && <button type="button" className="draft-take"
        aria-label={slideNumber ? 'Показать №' + slideNumber : 'Показать подготовленный стих'}
        title={'Показать в программе · ' + (props.prepared.reference || props.prepared.title)}
        disabled={!canPublish} onClick={props.publish}><ArrowRight size={15}/><span>Показать</span></button>}
      {hall && props.connected && <button type="button" className="clear-hall" title={clear}
        disabled={!enabled} aria-label={clear} onClick={props.clearHall}>
        <Square size={12}/><span>{state.advance_ms ? 'Стоп и снять в зале' : clear}</span>
      </button>}
      <DockMenu menuRef={props.menuRef} label="Режим и команды показа" title={modes[mode] + ' · Режим и команды показа'}
        trigger={<>{mode === 'draft' ? 'Предпросмотр' : modes[mode]}<ChevronDown size={13}/></>} active={mode !== 'program'}>
        <div className="monitor-sources" role="group" aria-label="Режим монитора">
          {(Object.keys(modes) as MonitorMode[]).map(key =>
            <button type="button" key={key} aria-pressed={key === mode} onClick={() => selectMode(key)}>
              {modes[key]}
            </button>)}
        </div>
        <div role="group" aria-label="Быстрые команды показа" className="monitor-actions">
          <button type="button" className="take-prepared" onClick={props.publish} disabled={!canPublish}
            title={props.prepared ? 'Показать в программе · ' + (props.prepared.reference || props.prepared.title) : 'Выберите материал'}>
            <ArrowRight size={14}/>Показать{slideNumber ? ' №' + slideNumber : props.prepared ? ' стих' : ''}
          </button>
          <button type="button" aria-label="Затемнить" aria-pressed={black} disabled={!enabled || !active.length} title="Затемнить все выходы · B"
            onClick={() => toggle('black')}><Square size={13}/>Затемнить<kbd className="shortcut-key">B</kbd></button>
          <button type="button" aria-label="Удержать" aria-pressed={frozen} disabled={!enabled || !active.length} title="Удержать все выходы · F"
            onClick={() => toggle('freeze')}><Snowflake size={14}/>Удержать<kbd className="shortcut-key">F</kbd></button>
          <button type="button" aria-label="Снять до логотипа" disabled={!enabled || !active.length}
            title={props.logoKeySlide ? 'Клавиша L занята слайдом «' + props.logoKeySlide + '» · L'
              : props.logo ? 'Снять всё и показать логотип · L' : 'Логотип не выбран — экраны станут пустыми · L'}
            onClick={props.clearToLogo}><Image size={14}/>Логотип<kbd className="shortcut-key">L</kbd></button>
        </div>
      </DockMenu>
    </div>
  </div>
}
