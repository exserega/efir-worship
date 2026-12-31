import { useEffect, useState } from 'react'
import type { Version } from '../protocol'
import { syncShowClock } from './showClock'

export function useFeed<T extends Version>(path: string) {
  const [snapshot, setSnapshot] = useState<T | null>(null)
  const [connected, setConnected] = useState(false)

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
        setSnapshot((current) => current?.epoch === data.epoch && current.revision >= data.revision ? current : data)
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

  const accept = (value: T) => setSnapshot((current) => {
    if (!current || (current.epoch === value.epoch && current.revision < value.revision)) return value
    return current
  })
  return { snapshot, connected, accept }
}
