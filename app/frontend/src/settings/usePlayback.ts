import { uiText } from '../i18n.ts'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { musicTap } from '../media/musicLevels'
import { buses, useRoute, type Bus, type Routing } from './audioRoutes'

type SinkContext = AudioContext & { setSinkId?: (id: string) => Promise<void> }

// В Web Audio один медиатег можно привязать только к одному источнику.
function outputGraph(element: HTMLMediaElement, metered: boolean) {
  const context: SinkContext = new AudioContext({ latencyHint: 'interactive' })
  const source = context.createMediaElementSource(element)
  const tap = metered ? musicTap(element, context) : null
  const mono = context.createGain()
  mono.channelCountMode = 'explicit'
  mono.channelCount = 1
  const pair = context.createChannelMerger(2)
  let queue = Promise.resolve()
  function disconnect() {
    source.disconnect()
    mono.disconnect()
    pair.disconnect()
  }
  function connect(routing: Routing) {
    if (tap) source.connect(tap)
    if (routing === 'stereo') source.connect(context.destination)
    else {
      source.connect(mono)
      mono.connect(pair, 0, routing === 'left' ? 0 : 1)
      pair.connect(context.destination)
    }
  }
  function select(id: string) {
    // Не даём предыдущему запросу назначить выход после нового выбора.
    const selected = queue.then(async () => {
      if (context.setSinkId) await context.setSinkId(id)
      else if (id) throw new Error(uiText("Выбор выхода недоступен"))
      if (context.state === 'suspended') void context.resume().catch(() => {})
      if (context.state !== 'running') {
        await new Promise<void>((resolve, reject) => {
          function check() {
            if (context.state !== 'running') return
            cleanup()
            resolve()
          }
          function cleanup() {
            window.clearTimeout(timer)
            context.removeEventListener('statechange', check)
          }
          const timer = window.setTimeout(() => { cleanup(); reject() }, 3000)
          context.addEventListener('statechange', check)
          check()
        })
      }
    })
    queue = selected.catch(() => {})
    return selected
  }
  return { context, disconnect, connect, select }
}

const channel = 'efir-playback-errors'

function warn(bus: Bus) {
  const message = buses[bus] + uiText(" · нет звука. Проверьте устройство в настройках аудиовыходов.")
  window.dispatchEvent(new CustomEvent(channel, { detail: message }))
  if (typeof BroadcastChannel !== 'undefined') {
    const sender = new BroadcastChannel(channel)
    sender.postMessage(message)
    sender.close()
  }
}

export function usePlaybackErrors(report: (message: string) => void) {
  useEffect(() => {
    const receiver = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(channel)
    const local = (e: Event) => report((e as CustomEvent<string>).detail)
    if (receiver) receiver.onmessage = e => report(e.data)
    window.addEventListener(channel, local)
    return () => {
      receiver?.close()
      window.removeEventListener(channel, local)
    }
  }, [report])
}

export function usePlayback(player: RefObject<HTMLMediaElement | null>, bus: Bus, audible = true, gain = 1,
  options?: 'metered' | { device: string; failed: () => void }) {
  const metered = options === 'metered'
  const preview = options === 'metered' ? undefined : options
  const route = useRoute(bus)
  const { id, routing, volume, muted, attempt } = preview?.device
    ? { ...route, id: preview.device, routing: 'stereo' as const, muted: false, volume: 60 } : route
  const onFailure = preview?.failed
  const graph = useRef<ReturnType<typeof outputGraph> | null>(null)
  const dispose = useRef<number | undefined>(undefined)
  const allowed = useRef(false)
  const silent = useRef(true)
  const [connection, setConnection] = useState<'opening'|'ready'|'failed'>('opening')

  useLayoutEffect(() => {
    clearTimeout(dispose.current)
    return () => {
      // StrictMode повторяет подключение с тем же тегом.
      dispose.current = window.setTimeout(() => { void graph.current?.context.close() }, 0)
    }
  }, [])

  useLayoutEffect(() => {
    const element = player.current
    if (!element) return
    let active = true
    let failed = false
    allowed.current = false
    element.muted = true
    if (!audible) return
    if (metered) setConnection('opening')

    function fail() {
      if (!active || failed || !element) return
      failed = true
      allowed.current = false
      element.muted = true
      graph.current?.disconnect()
      if (metered) {
        element.pause()
        setConnection('failed')
      }
      if (onFailure) onFailure()
      else warn(bus)
    }
    function ready() {
      if (!active || failed || !element) return
      graph.current?.connect(routing)
      allowed.current = true
      element.muted = silent.current
      if (metered) setConnection('ready')
    }
    async function checkDevice() {
      if (!id) return
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        if (!devices.some(d => d.kind === 'audiooutput' && d.deviceId === id)) fail()
      } catch { fail() }
    }
    try {
      if (!graph.current && (metered || id || routing !== 'stereo')) graph.current = outputGraph(element, metered)
      const output = graph.current
      if (output) {
        output.context.addEventListener('error', fail)
        void output.select(id).then(ready).catch(fail)
      } else ready()
    } catch { fail() }
    navigator.mediaDevices?.addEventListener('devicechange', checkDevice)
    return () => {
      active = false
      allowed.current = false
      element.muted = true
      graph.current?.disconnect()
      graph.current?.context.removeEventListener('error', fail)
      navigator.mediaDevices?.removeEventListener('devicechange', checkDevice)
    }
  }, [player, bus, audible, id, routing, attempt, onFailure, metered])

  useLayoutEffect(() => {
    silent.current = muted
    const element = player.current
    if (!element) return
    element.volume = volume / 100 * gain
    element.muted = !allowed.current || muted
  }, [player, volume, muted, gain])
  return connection
}
