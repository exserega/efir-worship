import { uiText } from '../i18n.ts'
import { protectionHint, useProtected } from './serviceGuard'
import { ChevronDown, MessageSquareText, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { ShowGraphics } from '../display/ShowGraphics'
import { SurfaceContent } from '../display/SlideContent'
import { StageCanvas } from '../stage/StageCanvas'
import { StageStudio } from '../stage/StageStudio'
import { stageUrl } from '../stage/types'
import type { StageOperation, StageScreen } from '../stage/types'
import type { Command, ShowLayers, StageMode, State } from '../protocol'
import { NotePanel } from './ShowControls'
import { MonitorButton, StageMonitors, stageHost, useStageMonitors } from './StageMonitors'
import './stage-panel.css'

type Props = {
  studioRequest?: { route?: string }; onStudioOpen: () => void
  state: State; enabled: boolean; command: (command: Command) => Promise<boolean>
  extra?: StageScreen; select: (id: string) => void; toggle: () => void; onOpen?: () => void; error: string
}

const presets: Record<StageMode, string> = {
  standard: uiText("Слайд и подсказка"), slides: uiText("Дублировать слайд"),
  lyrics: uiText("Пение · текущий и следующий текст"), timer: uiText("Таймер на весь экран"),
}

function Thumbnail({ state, layers }: { state: State; layers?: ShowLayers }) {
  const { program } = state
  const material = program.overlay ?? program.base
  const content = layers && { ...layers, stage_note: program.layers?.stage_note ?? '' }
  return <div className="screen stage-mini" aria-hidden="true">
    {layers?.template
      ? <StageCanvas layout={layers.template} material={material} next={program.base_next} layers={content}/>
      : <>
        {material && <SurfaceContent material={material} surface="stage" layers={content}
          next={layers?.stage_next === false ? null : program.base_next}/>}
        <ShowGraphics surface="stage" layers={content}/>
      </>}
  </div>
}

type Drawer = 'note' | 'add' | 'create' | 'rename' | 'settings' | 'monitors'

export function StagePanel({ studioRequest, onStudioOpen, state, command, enabled, toggle, onOpen, extra, select, error }: Props) {
  const [studio, edit] = useState<{ id?: string; name: string }>()
  const [name, setName] = useState('')
  const [drawer, show] = useState<Drawer>()
  const list = useRef<HTMLDivElement>(null)
  const displays = useStageMonitors()
  const screenName = extra?.name ?? uiText("Основная сцена")
  const screen = extra?.id
  useLayoutEffect(() => {
    if (!studioRequest) return
    const id = studioRequest.route?.split('=')[1] ?? ''
    if (studioRequest.route && id !== (screen ?? '')) {
      if (!id || state.stages?.some(s => s.id === id)) { select(id); return }
    }
    edit({ id:screen, name:screenName })
    onStudioOpen()
  }, [studioRequest, screen, screenName, select, onStudioOpen, state.stages])
  const locked = useProtected()
  const stage = extra?.output ?? state.outputs.stage
  const active = Boolean(state.armed && stage.enabled)
  const layers = extra ? stage.layers : state.program.layers
  const send = (operation: StageOperation) => command({action:'stage_edit',operation})
  const templates = state.stage_templates ?? []
  const template = layers?.template
  const latest = templates.find(t => t.id === template?.id)
  const hasUpdate = latest && JSON.stringify(latest) !== JSON.stringify(template)
  const preset = (value: StageMode, next_slide: boolean) => screen
    ? send({kind:'preset', screen, mode:value, next_slide})
    : command({action:'stage_layout',mode:value,next_slide})
  async function remove() {
    if (!extra || !confirm(uiText("Удалить экран «") + extra.name + uiText("»? Шаблоны сохранятся."))) return
    if (await send({kind:'remove', screen:extra.id})) {
      stageHost?.postMessage('stage-removed:' + extra.id)
      select('')
      show(undefined)
    }
  }
  const mode = layers?.stage_mode ?? 'standard'
  const timer = layers?.timers?.stage
  const follow = layers?.follow_audience_timer
  const devices = displays?.devices
  const canAttach = !!devices?.length && !displays?.labels[stageUrl(screen)]
  const expanded = drawer === 'settings' || drawer === 'monitors' || drawer === 'rename'
  const adding = drawer === 'add' || drawer === 'create'
  useLayoutEffect(() => {
    const container = list.current
    if (!container || !drawer) return
    const entry = container.querySelector<HTMLElement>('.stage-row[aria-expanded=true]')?.parentElement
    if (!entry) container.scrollTop = 0
    else {
      const top = entry.getBoundingClientRect().top - container.getBoundingClientRect().top
      const bottom = top + entry.offsetHeight - container.clientHeight
      if (top < 0) container.scrollTop += top
      else if (bottom > 0) container.scrollTop += Math.min(top, bottom)
    }
  }, [drawer, screen])
  function startNaming(create: boolean) {
    setName(create ? '' : screenName)
    show(create ? 'create' : 'rename')
  }
  const naming = <form className="stage-name" onSubmit={async e => {
    e.preventDefault()
    const id = drawer === 'create' ? crypto.randomUUID() : screen
    const kind = drawer === 'create' ? 'create' : 'rename'
    if (id && await send({kind, screen:id, name:name.trim()})) {
      select(id)
      show(kind === 'create' && devices?.length ? 'monitors' : 'settings')
    }
  }}>
    <input aria-label={uiText("Название экрана")} placeholder={uiText("Название экрана")} required autoFocus maxLength={80}
      value={name} onChange={e => setName(e.target.value)}/>
    <button disabled={!enabled || !name.trim()}>{drawer === 'create' ? uiText("Создать экран") : uiText("Сохранить")}</button>
    <button type="button" title={uiText("Отмена")} onClick={() => show(adding ? undefined : 'settings')}><X size={14}/></button>
  </form>
  const monitors = !locked && devices?.length ? <StageMonitors devices={devices} screen={screen} name={screenName}
    close={() => show(drawer === 'add' ? undefined : 'settings')}/> : null
  const settings = <div className="stage-settings">
    <div className="stage-target">
      {locked ? <span title={protectionHint}>{uiText("Монитор защищён")}</span> : <MonitorButton displays={displays} screen={screen} onOpen={onOpen} expanded={drawer === 'monitors'}
        open={() => show(drawer === 'monitors' ? 'settings' : 'monitors')}/>}
      <button disabled={!enabled || locked} aria-pressed={active}
        onClick={() => screen ? void send({kind:'switch',screen,value:!active}) : toggle()}>
        {screen ? active ? uiText("Выключить экран") : uiText("Включить экран") : active ? uiText("Выключить сцену") : uiText("Включить сцену")}
      </button>
    </div>
    {drawer === 'monitors' && monitors}
    <label>{uiText("Макет")}<select aria-label={uiText("Макет сцены")} disabled={!enabled} value={template?.id ?? mode} onChange={e => {
      const value = e.target.value
      if (templates.some(t => t.id === value)) void send({kind:'assign',screen,template_id:value})
      else void preset(value as StageMode, value === 'lyrics' || value === 'standard')
    }}>
      {Object.entries(presets).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      {templates.length > 0 && <optgroup label={uiText("Мои макеты")}>
        {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
      </optgroup>}
    </select></label>
    {template && layers?.hidden && !hasUpdate && <button className="button" disabled={!enabled}
      onClick={() => void send({kind:'assign',screen,template_id:template.id})}>{uiText("Вернуть макет после очистки")}</button>}
    {template && hasUpdate && <button className="button" disabled={!enabled} onClick={() => void send({kind:'assign', screen, template_id:template.id})}>
      {uiText("Применить новую версию")}</button>}
    {!template && (mode === 'standard' || mode === 'lyrics') && <label className="stage-next-toggle">
      <input type="checkbox" disabled={!enabled} checked={layers?.stage_next !== false}
        onChange={e => void preset(mode, e.target.checked)}/>
      {uiText("Следующий слайд на сцене")}
    </label>}
    <label>{uiText("Таймер")}<select aria-label={uiText("Таймер сцены")} disabled={!enabled} value={follow ? 'follow' : timer?.id ?? ''}
      onChange={e => {
        const value = e.target.value
        const choice = {timer_id: value === 'follow' ? null : value || null, follow_audience:value === 'follow'}
        if (screen) void send({kind:'timer', screen, ...choice})
        else void command({ action:'route_timer', surface:'stage', ...choice })
      }}>
      <option value="">{uiText("Без таймера")}</option>
      <option value="follow">{uiText("Как в зале")}</option>
      {state.timers?.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select></label>
    {timer && template && !template.blocks.some(b => b.source === 'timer') && <p>{uiText("Для показа добавьте блок «Таймер» в макет.")}</p>}
    {follow && <p>{timer ? uiText("Из зала · ") + timer.name : uiText("В зале таймер пока не выбран")}</p>}
    {!template && mode === 'timer' && !timer && <p>{uiText("Без таймера экран останется пустым.")}</p>}
    {extra && (drawer === 'rename' ? naming : <div className="stage-actions">
      <button disabled={!enabled} onClick={() => startNaming(false)}>{uiText("Переименовать экран")}</button>
      <button title={active ? uiText("Сначала выключите экран") : uiText("Удалить экран")}
        disabled={!enabled || active || locked} onClick={() => void remove()}><Trash2 size={14}/></button>
    </div>)}
  </div>
  const screens = [{ id:'', name:uiText("Основная сцена"), output:state.outputs.stage }, ...(state.stages ?? [])]
  return <div className="stage-panel" onKeyDown={e => {
    if (e.key === 'Escape' && !studio && drawer) { e.stopPropagation(); show(undefined) }
  }}>
    <div className="stage-heading">
      <h3>{uiText("Сцена")}</h3>
      <button title={uiText("Общая подсказка для сцен")} aria-expanded={drawer === 'note'}
        data-live={!!state.program.layers?.stage_note} onClick={() => show(drawer === 'note' ? undefined : 'note')}>
        <MessageSquareText size={15}/>
      </button>
      <button title={uiText("Редактор макетов")} onClick={() => edit({ id:screen, name:screenName })}><Pencil size={14}/></button>
      <button title={uiText("Добавить экран сцены")} disabled={!enabled || locked} aria-expanded={adding}
        onClick={() => adding ? show(undefined) : canAttach ? show('add') : startNaming(true)}><Plus size={18}/></button>
    </div>
    <div className="stage-list" ref={list}>
      <div hidden={drawer !== 'note'}><NotePanel stage state={state} enabled={enabled} command={command}/></div>
      {drawer === 'add' && <div className="stage-add">
        {monitors}
        <button disabled={!enabled} onClick={() => startNaming(true)}><Plus size={14}/>{uiText("Создать ещё один экран")}</button>
      </div>}
      {drawer === 'create' && naming}
      {screens.map(({ id, name, output }) => {
        const selected = id === (screen ?? '')
        const open = selected && expanded
        const data = id ? output.layers : state.program.layers
        const layout = data?.template?.name ?? presets[data?.stage_mode ?? 'standard']
        const live = !!(state.armed && output.enabled)
        const status = !live ? uiText("Выход выключен") : output.black ? uiText("Затемнение") : output.frozen ? uiText("Кадр удерживается") : uiText("Выход включён")
        return <div className="stage-entry" key={id}>
          <button className="stage-row" aria-label={name} aria-expanded={open} aria-pressed={selected}
            title={[name, layout, status, displays?.labels[stageUrl(id)]].filter(Boolean).join(' · ')}
            onClick={() => { select(id); show(open ? undefined : 'settings') }}>
            <span className="stage-summary">
              <strong><i data-live={live} title={status}/>{name}</strong>
              <span>{layout}</span>
            </span>
            <Thumbnail state={state} layers={data}/>
            <ChevronDown size={14}/>
          </button>
          {open && settings}
        </div>
      })}
    </div>
    {studio && <StageStudio templates={templates} assigned={template} screen={studio.id} screenName={studio.name}
      enabled={enabled} error={error} send={send} close={() => edit(undefined)}
      content={{material:state.program.overlay ?? state.program.base, next:state.program.base_next,
        layers:{...layers!,stage_note:state.program.layers?.stage_note ?? ''}}}/>}
  </div>
}
