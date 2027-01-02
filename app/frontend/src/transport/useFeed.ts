import { useEffect, useRef, useState } from 'react'
import type { Frame, State } from '../protocol'
import { applyAudienceShape } from '../display/audienceShape'
import { syncShowClock } from './showClock'

export function useFeed<T extends State | Frame>(path: string) {
  const [snapshot, setSnapshot] = useState<T | null>(null)
  const latest = useRef<T | null>(null)
  const [connected, setConnected] = useState(false)

  function receive(data: T, fromCommand = false) {
    const current = latest.current
    if (current && (current.epoch === data.epoch ? current.revision >= data.revision : fromCommand)) return
    latest.current = data
    applyAudienceShape('surface' in data ? data.audience_shape : data.preferences?.audience_shape)
    setSnapshot(data)
  }

  useEffect(() => {
    let stopped = false
    let socket: WebSocket
    let retry: ReturnType<typeof setTimeout>
    let timeout: ReturnType<typeof setTimeout>
    const connect = () => {
      socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + path)
      timeout = setTimeout(() => socket.close(), 12000)
      socket.onmessage = (event) => {
        if (stopped) return
        const data: T = JSON.parse(event.data)
        syncShowClock(data.now_ms)
        clearTimeout(timeout)
        timeout = setTimeout(() => socket.close(), 12000)
        receive(data)
        setConnected(true)
      }
      socket.onclose = () => {
        clearTimeout(timeout)
        if (stopped) return
        setConnected(false)
        retry = setTimeout(connect, 850)
      }
    }
    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      clearTimeout(timeout)
      socket.close()
    }
  }, [path])

  const accept = (value: T) => receive(value, true)
  return { snapshot, connected, accept }
}
