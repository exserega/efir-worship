import { CopyPlus, Plus } from 'lucide-react'
import { useState } from 'react'
import { Group, Pill, Row, Switch, type Tone } from '../settings/ui'
import { entry as setting } from '../settings/catalog'
import { OutputName } from './OutputNames'
import { audience, labels, stage, type Device, type Slot } from './outputs'

export type Entry = { slot: string; route: string; name: string; output: { enabled?: boolean } }

type Props = {
  entries: Entry[]; slots: Slot[]; devices: Device[]; selected: string; armed: boolean
  enabled: boolean; obs: boolean
  select: (slot: string) => void; assign: (slot: string, device: Device) => void
  toggle: (entry: Entry) => void; toggleObs: () => void
  addMirror: () => void; addStage: (name: string) => Promise<boolean>
}

export function outputState(entry: Entry, slot: Slot | undefined, armed: boolean): [Tone, string] {
  const active = !!(armed && entry.output.enabled)
  if (slot && ['missing', 'error', 'lost'].includes(slot.status)) return ['warn', labels[slot.status]]
  if (active) return !slot ? ['warn', 'Нет монитора'] : slot.status === 'live' ? ['ok', 'Включён'] : ['warn', 'Нет кадра']
  return slot && ['ready', 'live'].includes(slot.status) ? ['off', 'Готов'] : ['off', 'Выключен']
}

/** Строки выходов: роль, название на пульте, монитор, состояние и включение. */
export function OutputList(props: Props) {
  const { entries, slots, devices, selected, armed, enabled, obs, select, assign, toggle, toggleObs } = props
  const [adding, add] = useState(false)
  const [name, rename] = useState('')
  const footer = adding ? <form className="screen-add" onSubmit={async event => {
    event.preventDefault()
    if (await props.addStage(name.trim())) { add(false); rename('') }
  }}>
    <input placeholder="Название сцены" aria-label="Название сцены" autoFocus maxLength={80} value={name}
      onChange={event => rename(event.target.value)}/>
    <button type="button" onClick={() => { add(false); rename('') }}>Отмена</button>
    <button className="pref-primary" disabled={!enabled || !name.trim()}>Создать</button>
  </form> : <>
    <button title="Дублировать зал на другой монитор" disabled={!enabled} onClick={props.addMirror}>
      <CopyPlus size={14} aria-hidden="true"/>Копия зала</button>
    <button title="Добавить экран сцены" disabled={!enabled} onClick={() => add(true)}>
      <Plus size={14} aria-hidden="true"/>Экран сцены</button>
  </>

  return <Group title="Выходы" id="screens.outputs" hint={setting('screens.outputs').hint} footer={footer}>
    {entries.map(item => {
      const slot = slots.find(s => s.slot === item.slot)
      const active = !!(armed && item.output.enabled)
      const ready = slot?.status === 'live' || slot?.status === 'ready'
      const [tone, status] = outputState(item, slot, armed)
      const role = item.route === audience ? 'audience' : 'stage'
      const mirror = role === 'audience' && item.slot !== audience
      const main = item.slot === audience ? 'audience' : item.slot === stage ? 'stage' : undefined
      const detail = slot?.device ? (slot.status === 'missing' ? 'Монитор отключён · ' + slot.label : slot.label) :
        'Монитор не назначен'
      return <Row key={item.slot} name={'screens.' + item.slot} selected={item.slot === selected}
        lead={<span className="pref-dot" data-role={role}/>} warn={!slot?.device || slot.status === 'missing'}
        detail={mirror ? 'Копия зала · ' + detail : detail}
        label={<span className="screen-name">
          <button className="screen-row" aria-pressed={item.slot === selected} title="Показать параметры вывода"
            onClick={() => select(item.slot)}>{item.name}</button>
          {main && <OutputName id={main}/>}
        </span>}>
        <Pill tone={tone}>{status}</Pill>
        <select aria-label={'Монитор · ' + item.name} value={slot?.device ?? ''} title={slot?.label}
          onChange={event => {
            const device = devices.find(d => d.device === event.target.value)
            if (device) assign(item.slot, device)
          }}>
          <option value="" disabled>{slot?.status === 'missing' ? 'Отключён · ' + slot.label : 'Выберите монитор'}</option>
          {devices.map(d => <option key={d.device} disabled={!!d.route && d.route !== item.slot} value={d.device}>
            {d.label}{d.route && d.route !== item.slot ? ' · занят' : ''}
          </option>)}
        </select>
        <Switch label={'Выход «' + item.name + '»'} checked={active} disabled={!enabled || (!active && !ready)}
          title={!active && !ready ? 'Сначала назначьте монитор' : mirror ? 'Действует на зал и все копии' : undefined}
          onChange={() => toggle(item)}/>
      </Row>
    })}
    <Row name="screens.obs" label="OBS" lead={<span className="pref-dot" data-role="obs"/>}
      detail="Источник «Браузер» · /display/obs">
      <Pill tone={obs ? 'ok' : 'off'}>{obs ? 'Включён' : 'Выключен'}</Pill>
      <span aria-hidden="true"/>
      <Switch label="Выход «OBS»" checked={obs} disabled={!enabled} onChange={toggleObs}/>
    </Row>
  </Group>
}
