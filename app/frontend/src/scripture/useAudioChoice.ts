import { useSyncExternalStore } from 'react'

const event = 'efir-audio-choice'
const desktop = location.pathname === '/' && new URLSearchParams(location.search).get('capture') === 'desktop'
const startupKey = 'efir-voice-autostart'

function subscribe(change: () => void) {
  window.addEventListener('storage', change)
  window.addEventListener(event, change)
  return () => {
    window.removeEventListener('storage', change)
    window.removeEventListener(event, change)
  }
}

function select(name: string, value: string) {
  localStorage.setItem(name, value)
  window.dispatchEvent(new Event(event))
}

export function useAudioChoice() {
  // The desk never opens a microphone on its own until the operator asks for it once.
  const autoStart = useSyncExternalStore(subscribe, () =>
    desktop ? localStorage.getItem(startupKey) === 'on' : undefined)
  const input = useSyncExternalStore(subscribe, () => localStorage.getItem('efir-voice-input') ?? 'auto')
  const channel = useSyncExternalStore(subscribe, () => localStorage.getItem('efir-voice-channel') === '1' ? '1' : '0')
  const device = useSyncExternalStore(subscribe, () => localStorage.getItem('efir-voice-device') ?? '')
  const side = useSyncExternalStore(subscribe, () => localStorage.getItem('efir-voice-side') ?? 'mix')
  const saved = useSyncExternalStore(subscribe, () => localStorage.getItem('efir-dante-receiver'))
  const receiver = input === 'efir' || input === 'python' ? input : saved === 'efir' ? 'efir' : 'python'
  return {
    input, channel, device, side, receiver, autoStart,
    selectAutoStart: (enabled: boolean) => select(startupKey, enabled ? 'on' : 'off'),
    selectDevice: (value: string) => {
      select('efir-voice-device', value)
      select('efir-voice-side', 'mix')
    },
    selectSide: (value: string) => select('efir-voice-side', value),
    selectInput(value: string) {
      localStorage.setItem('efir-dante-receiver', value === 'efir' || value === 'python' ? value : receiver)
      select('efir-voice-input', value)
    },
    selectChannel: (value: string) => select('efir-voice-channel', value),
  }
}
