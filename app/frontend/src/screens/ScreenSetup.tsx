import { useEffect, useRef, useState } from 'react'
import { RefreshCw, X } from 'lucide-react'
import { stageUrl } from '../stage/types'
import type { Command, State } from '../protocol'
import { Group, Hint, IconButton, PageHead, Row } from '../settings/ui'
import { audience, screenCommand, stage, zones } from './outputs'
import type { Device, Displays, Settings } from './outputs'
import { MonitorMap } from './MonitorMap'
import { OutputList, type Entry } from './OutputList'
import { AdvancedOptions, DraftActions, correction, useOutputDraft } from './ScreenOptions'
import './screens.css'

type Props = {
  state:State; displays:Displays; initial:string; enabled:boolean; error:string
  command:(command:Command)=>Promise<boolean>; layouts:(route:string)=>void
} & ({embedded:true; close?:never} | {embedded?:false; close:()=>void})

const testHint = 'На выбранном мониторе появится тестовое изображение на 10 секунд. Оно временно закроет показ.'

export function ScreenSetup({ embedded, state, displays, initial, enabled, error, close, command, layouts }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selection, select] = useState(initial)
  const [mirror, addMirror] = useState('')
  const [advanced, openAdvanced] = useState(false)
  const devices = displays.devices ?? []
  const slots = displays.slots ?? []
  const mirrors = slots.filter(s => s.route === audience && s.slot !== audience).map(s => s.slot)
  if (mirror && !slots.some(s => s.slot === mirror)) mirrors.push(mirror)
  useEffect(() => {
    if (mirror && displays.slots?.some(s => s.slot === mirror)) addMirror('')
  }, [mirror,displays.slots])
  const entries: Entry[] = [
    {slot:audience,route:audience,name:'Зал',output:state.outputs.audience},
    ...mirrors.map((slot,i) => ({slot,route:audience,name:'Копия зала '+(i+1),output:state.outputs.audience})),
    {slot:stage,route:stage,name:'Основная сцена',output:state.outputs.stage},
    ...(state.stages ?? []).map(s => ({slot:stageUrl(s.id),route:stageUrl(s.id),name:s.name,output:s.output})),
  ]
  const entry = entries.find(e => e.slot === selection) ?? entries[0]
  const {slot, route, output} = entry
  const assigned = slots.find(s => s.slot === slot)
  const isMirror = route === audience && slot !== audience
  const active = !!(state.armed && output.enabled)
  const warn = active && assigned?.status !== 'live'
  const draft = useOutputDraft(assigned?.device ? assigned : undefined)
  const names = Object.fromEntries(entries.map(e => [e.slot, e.name]))
  useEffect(() => {
    dialog.current?.showModal()
    return () => screenCommand('stop-test')
  }, [])
  useEffect(() => { if (!assigned?.device) openAdvanced(false) }, [assigned?.device])

  function assign(target:string, device:Device) {
    const current = slots.find(s => s.slot === target)
    const on = target === slot ? active : !!(state.armed && entries.find(e => e.slot === target)?.output.enabled)
    if (device.route && device.route !== target) return
    if (device.route === target && current?.status !== 'error') return
    if (on && !confirm('Выход включён. Показать текущий кадр на устройстве «'+device.label+'»?')) return
    screenCommand('assign',{slot:target,device:device.device})
  }
  function test(pattern:string) {
    const text = pattern === 'identify' ? 'На всех мониторах появятся номера на 3 секунды.' :
      'На выбранном мониторе появится тестовое изображение на 10 секунд.'
    if (confirm(text+' Оно временно закроет показ. Продолжить?')) screenCommand(pattern,{slot})
  }
  function toggle(item:Entry) {
    const on = !!(state.armed && item.output.enabled)
    if (item.route === audience || item.route === stage) void command({action:'screen',surface:item.route === stage ? 'stage' : 'audience',value:!on})
    else void command({action:'stage_edit',operation:{kind:'switch',screen:item.route.split('=')[1],value:!on}})
  }
  const obs = !!(state.armed && state.outputs.obs.enabled)

  const actions = <>
    <span className="identify">
      <button onClick={() => test('identify')}>Определить экраны</button>
      <Hint text="На всех мониторах появятся номера на 3 секунды. Номера временно закроют показ."/>
    </span>
    <IconButton label="Обновить мониторы" onClick={() => screenCommand('refresh')}><RefreshCw size={15} aria-hidden="true"/></IconButton>
  </>
  const monitorDetail = !assigned ? 'Не назначен · выберите монитор на схеме или в строке выхода' :
    (assigned.saved ? 'Назначение запомнено на этом ПК' : 'Временное назначение до закрытия пульта') +
    (isMirror ? ' · включение зала действует и на копии' : '')
  const problem = error || displays.message || (warn ? 'Выход включён на сервере. Нет подтверждения от окна монитора.' : '')

  const body = advanced && assigned?.device ?
    <AdvancedOptions output={assigned} name={entry.name} draft={draft} back={() => openAdvanced(false)}/> : <>
    <section aria-label="Мониторы" data-setting="screens.setup">
      <MonitorMap devices={devices} slots={slots} slot={slot} names={names} target={entry.name}
        assign={device => assign(slot, device)}/>
    </section>
    <OutputList entries={entries} slots={slots} devices={devices} selected={slot} armed={!!state.armed}
      enabled={enabled} obs={obs} select={select} assign={assign} toggle={toggle}
      toggleObs={() => void command({ action:'screen', surface:'obs', value:!obs })}
      addMirror={() => { const id = mirror || crypto.randomUUID(); addMirror(id); select(id) }}
      addStage={async name => {
        const screen = crypto.randomUUID()
        if (!await command({action:'stage_edit',operation:{kind:'create',screen,name}})) return false
        select(stageUrl(screen))
        return true
      }}/>
    <Group title={entry.name + ' · вывод'} error={problem || undefined}
      footer={draft.dirty ? <DraftActions draft={draft}/> : undefined}>
      <Row name="screen.monitor" label="Монитор" detail={monitorDetail} warn={!assigned}>
        {(assigned || isMirror) && <button onClick={() => {
          if (active && assigned?.device && !confirm('Отключить монитор от показа?')) return
          if (assigned) screenCommand('detach',{slot})
          if (isMirror) { addMirror(''); select(audience) }
        }}>{isMirror ? 'Убрать копию' : 'Отключить'}</button>}
      </Row>
      {assigned?.device && <>
        <Row name="screen.zone" label="Область вывода">
          <select aria-labelledby="pref-screen.zone" value={draft.options.zone}
            onChange={e => draft.change({zone:e.target.value as Settings['zone']})}>
            {Object.entries(zones).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </Row>
        <Row name="screen.test" label="Проверка изображения" hint={testHint}>
          <button onClick={() => test('grid')}>Сетка</button>
          <button onClick={() => test('bars')}>Полосы</button>
          <button onClick={() => screenCommand('stop-test')}>Снять тест</button>
        </Row>
        <Row name="screen.correction" label="Цвет, углы и слои" detail={correction(draft.options)}>
          <button onClick={() => openAdvanced(true)}>Настроить ›</button>
        </Row>
      </>}
      {route !== audience && <Row name="screen.layouts" label="Макеты сцены" detail="Что видят музыканты на этом экране">
        <button onClick={() => layouts(route)}>Изменить…</button>
      </Row>}
    </Group>
  </>

  if (embedded) return <div className="screen-setup embedded-screens">
    <PageHead title="Экраны">{actions}</PageHead>
    {body}
  </div>
  return <dialog className="screen-setup pref-scope" ref={dialog} aria-label="Настройка экранов"
    onCancel={close} onKeyDown={e => { e.stopPropagation(); if (e.ctrlKey && e.altKey && e.code === 'Digit1') close() }}>
    <header className="pref-toolbar"><strong>Настройка экранов</strong>{actions}
      <IconButton label="Закрыть настройки экранов" onClick={close}><X size={17} aria-hidden="true"/></IconButton></header>
    <div className="screen-scroll pref-content"><div className="pref-page pref-wide">{body}</div></div>
  </dialog>
}
