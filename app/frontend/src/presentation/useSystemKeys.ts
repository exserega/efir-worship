import { useEffect, useState } from 'react'
import { chooseShowKey, useShowKeyChoice } from './showKeyChoice'
import { stageHost as host } from './StageMonitors'

export interface SystemKeys {
  // Клавиши, которые удерживает другая программа.
  busy: string[]
}

// Просит окно Windows занять клавиши показа поверх всех программ. В браузере и при выключенных экранах их нет.
// Пока оператор назначает клавишу, окно ждёт её нажатия, а показ этими клавишами не управляется.
export function useSystemKeys(wanted: boolean): SystemKeys | undefined {
  const [system, update] = useState<SystemKeys>()
  const { keys, picking } = useShowKeyChoice()
  const request = picking ? 'pick' : wanted ? `on:${keys.next},${keys.previous}` : undefined
  useEffect(() => {
    if (!host || !request) return
    function receive(event: Event) {
      const reply = (event as MessageEvent).data
      if (reply?.type === 'show-keys') update({ busy:reply.busy })
      if (reply?.type === 'show-keys-pick') chooseShowKey(reply.key)
    }
    host.addEventListener('message', receive)
    host.postMessage('show-keys:' + request)
    return () => {
      host?.removeEventListener('message', receive)
      host?.postMessage('show-keys:off')
      update(undefined)
    }
  }, [request])
  return system
}
