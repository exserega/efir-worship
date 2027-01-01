import { uiText } from '../i18n.ts'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

export function useDevices() {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [issue, report] = useState('')
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const current = ++generation.current
    try {
      const list = await navigator.mediaDevices.enumerateDevices()
      if (current !== generation.current) return
      setDevices(list.filter(d => d.deviceId && d.label))
      report('')
    } catch { report(uiText("Windows не вернула список аудиоустройств.")) }
  }, [])

  useEffect(() => {
    void refresh()
    navigator.mediaDevices?.addEventListener('devicechange', refresh)
    return () => {
      generation.current++
      navigator.mediaDevices?.removeEventListener('devicechange', refresh)
    }
  }, [refresh])

  async function reveal() {
    setBusy(true)
    try {
      // WebView2 скрывает имена до получения разрешения на захват.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      try { await refresh() }
      finally { stream.getTracks().forEach(t => t.stop()) }
    } catch { report(uiText("Доступ к микрофону закрыт. Проверьте разрешения Windows и пульта.")) }
    finally { setBusy(false) }
  }

  return {
    inputs: useMemo(() => devices.filter(d => d.kind === 'audioinput' && d.deviceId !== 'default'), [devices]),
    outputs: devices.filter(d => d.kind === 'audiooutput' && d.deviceId !== 'default'),
    defaultOutputGroup: devices.find(d => d.kind === 'audiooutput' && d.deviceId === 'default')?.groupId,
    issue, busy, refresh, reveal,
  }
}

export type Devices = ReturnType<typeof useDevices>
