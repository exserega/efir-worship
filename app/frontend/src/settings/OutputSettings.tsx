import { uiText } from '../i18n.ts'
import { Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { buses, changeRoute, defaults, useRoute, type Bus, type Routing } from './audioRoutes'
import type { Devices } from './devices'
import { entry } from './catalog'
import { Group, IconButton, Row, labelId } from './ui'

const notes = { music: uiText("звучит с пульта"), video: uiText("зал или пульт") }

function Output({ bus, devices }: { bus: Bus; devices: Devices }) {
  const route = useRoute(bus)
  const [draft, edit] = useState<{ id: string; routing: Routing }>()
  const [busy, wait] = useState(false)
  const [error, report] = useState('')
  const { id, routing } = draft ?? route
  const current = devices.outputs.find(d => d.deviceId === id)
  const missing = !!id && !current
  const changed = id !== route.id || routing !== route.routing
  const name = buses[bus]

  async function apply() {
    wait(true)
    report('')
    try {
      if (id) {
        // Проверяем доступ к устройству без воспроизведения сигнала.
        const probe = new Audio()
        await probe.setSinkId(id)
        if (!('setSinkId' in AudioContext.prototype)) throw new Error()
      }
      changeRoute(bus, { id, label: current?.label ?? '', routing, attempt: crypto.randomUUID() })
      edit(undefined)
    } catch { report(uiText("Устройство недоступно. Проверьте разрешения и обновите список.")) }
    finally { wait(false) }
  }

  const footer = changed ? <>
    <button disabled={busy} onClick={() => { edit(undefined); report('') }}>{uiText("Отмена")}</button>
    <button className="pref-primary" disabled={busy || missing} onClick={apply}>{uiText("Применить маршрут")}</button>
  </> : id && !missing ? <>
    <span>{uiText("Маршрут применён")}</span>
    <button disabled={busy} onClick={apply}>{uiText("Переподключить")}</button>
  </> : undefined

  const setting = bus === 'music' ? 'audio.music' : 'audio.video'
  return <Group title={name} note={notes[bus]} id={setting} hint={entry(setting).hint} footer={footer}
    error={error || (missing ? uiText("Выход скрыт или отключён. Проверьте список устройств.") : undefined)}>
    <Row id="audio.device" scope={bus}>
      <select aria-labelledby={labelId('audio.device', bus)} title={current?.label || (missing ? route.label : undefined)}
        value={id} disabled={busy} onChange={e => {
          report('')
          edit({ id: e.target.value, routing })
        }}>
        <option value="">{uiText("По умолчанию в Windows")}</option>
        {missing && <option value={id} disabled>{route.label || uiText("Выбранный выход")}{uiText(" · недоступно")}</option>}
        {devices.outputs.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
      </select>
    </Row>
    <Row id="audio.channels" scope={bus}>
      <select aria-labelledby={labelId('audio.channels', bus)} value={routing} disabled={busy}
        onChange={e => edit({ id, routing: e.target.value as Routing })}>
        <option value="stereo">{uiText("Стерео · L + R")}</option>
        <option value="left">{uiText("Моно → левый (L)")}</option>
        <option value="right">{uiText("Моно → правый (R)")}</option>
      </select>
    </Row>
    <Row id="audio.volume" scope={bus}>
      <div className="pref-volume">
        <IconButton label={uiText("Без звука · ") + name} title={route.muted ? uiText("Вернуть звук") : uiText("Выключить звук")}
          aria-pressed={route.muted} onClick={() => changeRoute(bus, { muted: !route.muted })}>
          {route.muted ? <VolumeX size={16} aria-hidden="true"/> : <Volume2 size={16} aria-hidden="true"/>}
        </IconButton>
        <input aria-label={uiText("Громкость · ") + name} type="range" min="0" max="100" value={route.volume}
          onChange={e => changeRoute(bus, { volume: Number(e.target.value) })}/>
        <button className="pref-volume-value" title={uiText("Вернуть исходную громкость")} aria-label={uiText("Сбросить громкость · ") + name}
          onClick={() => changeRoute(bus, { volume: defaults(bus).volume })}>{route.volume}%</button>
      </div>
    </Row>
  </Group>
}

export function OutputSettings({ devices }: { devices: Devices }) {
  return <>
    <Output bus="music" devices={devices}/>
    <Output bus="video" devices={devices}/>
  </>
}
