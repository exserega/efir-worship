import { uiText } from '../i18n.ts'
import { Check, ChevronDown, Monitor } from 'lucide-react'
import { useEffect, useState } from 'react'
import { stageUrl } from '../stage/types'
import type { Device, Displays } from '../screens/outputs'

type Host = EventTarget & { postMessage: (message: string) => void }

export const stageHost = (window as Window & { chrome?: { webview?: Host } }).chrome?.webview

export function useStageMonitors() {
  const [displays, update] = useState<Displays>()
  useEffect(() => {
    if (!stageHost) return
    function receive(event: Event) {
      const status = (event as MessageEvent).data
      if (status?.type === 'stage-monitor') update(status)
    }
    stageHost.addEventListener('message', receive)
    stageHost.postMessage('stage-monitor')
    return () => stageHost?.removeEventListener('message', receive)
  }, [])
  return displays
}

export function MonitorButton({ displays, screen, expanded, open, onOpen }: {
  displays?: Displays; screen?: string; expanded: boolean; open: () => void; onOpen?: () => void
}) {
  const route = stageUrl(screen)
  const target = displays?.labels[route]
  const text = displays?.rehearsal ? uiText("Репетиция · только в окне")
    : target || (stageHost ? uiText("Выбрать монитор") : uiText("Открыть в окне"))
  const label = <><Monitor size={14}/><span>{text}</span>{stageHost && <ChevronDown size={13}/>}</>
  return displays?.devices?.length
    ? <button className="stage-picker" title={text} aria-expanded={expanded} onClick={open}>{label}</button>
    : <a className="stage-picker" href={route} target="_blank" rel="noreferrer" title={text}
      onClick={onOpen && !screen ? event => { event.preventDefault(); onOpen() } : undefined}>{label}</a>
}

export function StageMonitors({ devices, screen, name, close }: {
  devices: Device[]; screen?: string; name: string; close: () => void
}) {
  const route = stageUrl(screen)
  const x = Math.min(...devices.map(d => d.x))
  const y = Math.min(...devices.map(d => d.y))
  const width = Math.max(...devices.map(d => d.x + d.width)) - x
  const height = Math.max(...devices.map(d => d.y + d.height)) - y
  function assign(device: string) {
    stageHost?.postMessage('stage-target:' + (screen ?? '') + ':' + device)
    close()
  }
  return <section className="stage-devices" aria-label={uiText("Мониторы Windows")}>
    <h4>{uiText("Монитор · ")}{name}</h4>
    {devices.map(d => {
      const selected = d.route === route
      const busy = d.route && !selected
      return <button key={d.device} disabled={Boolean(busy)} aria-pressed={selected}
        onClick={() => selected ? close() : assign(d.device)}>
        <svg aria-hidden="true" viewBox={[x,y,width,height].join(' ')}>
          {devices.map(item => <rect key={item.device} x={item.x} y={item.y} width={item.width} height={item.height}
            fill={item === d ? 'var(--stage-monitor)' : 'var(--well)'} stroke="var(--panel)" vectorEffect="non-scaling-stroke"/>)}
        </svg>
        <span>{d.label}{busy && <small>{!d.route?.startsWith('/display/stage') ? uiText("Занят залом") : uiText("Занят другой сценой")}</small>}</span>
        {selected && <Check size={15}/>}
      </button>
    })}
    {devices.some(d => d.route === route) &&
      <button onClick={() => assign('disconnect')}>{uiText("Отключить монитор")}</button>}
  </section>
}
