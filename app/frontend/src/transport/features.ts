import { useEffect, useState } from 'react'
import { api } from './http'
import type { Kind } from './liveInputs'

type Features = { meaning:boolean; ndi:boolean; web:boolean }
let request:Promise<Features> | undefined

export function useFeatures() {
  const [features,set] = useState<Features>()
  useEffect(() => {
    request ??= api<Features>('/api/features')
    request.then(set).catch(() => { /* Старый сервер не сообщает об установленных компонентах. */ })
  }, [])
  return features
}

export function missingInput(features:Features | undefined, kind:Kind) {
  return (kind === 'ndi' || kind === 'web') && features?.[kind] === false
}
