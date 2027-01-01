import { uiText } from '../i18n.ts'
import { useSyncExternalStore } from 'react'

export type Bus = 'music' | 'video'
export type Routing = 'stereo' | 'left' | 'right'
export type Route = { id: string; label: string; routing: Routing; volume: number; muted: boolean; attempt?: string }
export const buses = { music: uiText("Музыка"), video: uiText("Звук роликов") }
const key = (bus: Bus) => 'efir-output-' + bus
const event = 'efir-output-change'

export function defaults(bus: Bus): Route {
  return { id: '', label: '', routing: 'stereo', volume: bus === 'video' ? 100 : 60, muted: false }
}

function subscribe(onChange: () => void) {
  window.addEventListener(event, onChange)
  window.addEventListener('storage', onChange)
  return () => {
    window.removeEventListener(event, onChange)
    window.removeEventListener('storage', onChange)
  }
}

function read(bus: Bus, raw: string | null): Route {
  if (!raw) return defaults(bus)
  try {
    const route = JSON.parse(raw)
    if (typeof route.id === 'string' && typeof route.label === 'string' &&
        ['stereo','left','right'].includes(route.routing) && typeof route.muted === 'boolean' &&
        Number.isInteger(route.volume) && route.volume >= 0 && route.volume <= 100) return route
  } catch { /* Повреждённое назначение нельзя отправлять в системные колонки. */ }
  return { ...defaults(bus), muted: true }
}

export function useRoute(bus: Bus) {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key(bus)))
  return read(bus, raw)
}

export function changeRoute(bus: Bus, patch: Partial<Route>) {
  const current = read(bus, localStorage.getItem(key(bus)))
  localStorage.setItem(key(bus), JSON.stringify({ ...current, ...patch }))
  window.dispatchEvent(new Event(event))
}
