import { closingQuote, uiText } from '../i18n.ts'
import { CopyPlus, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'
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
  stream?: ReactNode
}

export function outputState(entry: Entry, slot: Slot | undefined, armed: boolean): [Tone, string] {
  const active = !!(armed && entry.output.enabled)
  if (slot && ['missing', 'error', 'lost'].includes(slot.status)) return ['warn', labels[slot.status]]
  if (active) return !slot ? ['warn', uiText("Нет монитора")] : slot.status === 'live' ? ['ok', uiText("Включён")] : ['warn', uiText("Нет кадра")]
  return slot && ['ready', 'live'].includes(slot.status) ? ['off', uiText("Готов")] : ['off', uiText("Выключен")]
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
    <input placeholder={uiText("Название сцены")} aria-label={uiText("Название сцены")} autoFocus maxLength={80} value={name}
      onChange={event => rename(event.target.value)}/>
    <button type="button" onClick={() => { add(false); rename('') }}>{uiText("Отмена")}</button>
    <button className="pref-primary" disabled={!enabled || !name.trim()}>{uiText("Создать")}</button>
  </form> : <>
    <button title={uiText("Дублировать зал на другой монитор")} disabled={!enabled} onClick={props.addMirror}>
      <CopyPlus size={14} aria-hidden="true"/>{uiText("Копия зала")}</button>
    <button title={uiText("Добавить экран сцены")} disabled={!enabled} onClick={() => add(true)}>
      <Plus size={14} aria-hidden="true"/>{uiText("Экран сцены")}</button>
  </>

  return <Group title={uiText("Выходы")} id="screens.outputs" hint={setting('screens.outputs').hint} footer={footer}>
    {entries.map(item => {
      const slot = slots.find(s => s.slot === item.slot)
      const active = !!(armed && item.output.enabled)
      const ready = slot?.status === 'live' || slot?.status === 'ready'
      const [tone, status] = outputState(item, slot, armed)
      const role = item.route === audience ? 'audience' : 'stage'
      const mirror = role === 'audience' && item.slot !== audience
      const main = item.slot === audience ? 'audience' : item.slot === stage ? 'stage' : undefined
      const detail = slot?.device ? (slot.status === 'missing' ? uiText("Монитор отключён · ") + slot.label : slot.label) :
        uiText("Монитор не назначен")
      return <Row key={item.slot} name={'screens.' + item.slot} selected={item.slot === selected}
        lead={<span className="pref-dot" data-role={role}/>} warn={!slot?.device || slot.status === 'missing'}
        detail={mirror ? uiText("Копия зала · ") + detail : detail}
        label={<span className="screen-name">
          <button className="screen-row" aria-pressed={item.slot === selected} title={uiText("Показать параметры вывода")}
            onClick={() => select(item.slot)}>{item.name}</button>
          {main && <OutputName id={main}/>}
        </span>}>
        <Pill tone={tone}>{status}</Pill>
        <select aria-label={uiText("Монитор · ") + item.name} value={slot?.device ?? ''} title={slot?.label}
          onChange={event => {
            const device = devices.find(d => d.device === event.target.value)
            if (device) assign(item.slot, device)
          }}>
          <option value="" disabled>{slot?.status === 'missing' ? uiText("Отключён · ") + slot.label : uiText("Выберите монитор")}</option>
          {devices.map(d => <option key={d.device} disabled={!!d.route && d.route !== item.slot} value={d.device}>
            {d.label}{d.route && d.route !== item.slot ? uiText(" · занят") : ''}
          </option>)}
        </select>
        <Switch label={uiText("Выход «") + item.name + closingQuote} checked={active} disabled={!enabled || (!active && !ready)}
          title={!active && !ready ? uiText("Сначала назначьте монитор") : mirror ? uiText("Действует на зал и все копии") : undefined}
          onChange={() => toggle(item)}/>
      </Row>
    })}
    <Row name="screens.obs" label="OBS" lead={<span className="pref-dot" data-role="obs"/>}
      detail={uiText("Источник «Браузер» · /display/obs")}>
      <Pill tone={obs ? 'ok' : 'off'}>{obs ? uiText("Включён") : uiText("Выключен")}</Pill>
      <span aria-hidden="true"/>
      <Switch label={uiText("Выход «OBS»")} checked={obs} disabled={!enabled} onChange={toggleObs}/>
    </Row>
    {props.stream}
  </Group>
}
