import type { Version } from '../protocol'
import { api, json } from './http'

export type Source = 'auto' | 'ru' | 'en'
export type TranslationPhase = 'off' | 'connecting' | 'waiting' | 'opening' | 'running' | 'stopping' | 'error'
export type Languages = { source: Source; langs: string[] }
export interface TranslationStatus extends Version, Languages {
  phase: TranslationPhase
  generation: number
  run_id: string | null
  started: number | null
  counts: Record<string,number>
  active: string[]
  direct: string | null
  pending: string[]
  receiving: string[]
  estimated_usd: number | null
  warning: string
  message: string
  api: string
  url: string
  insecure: boolean
  project: string
  model: string
  location: string
  issue: string
  named: boolean | null
  channel: number | null
  level: number | null
  probing: boolean
  input_error: string
}

type AudioInput = { named: boolean; channel: number }
type Operation = { action: 'probe' } & AudioInput
  | { action: 'stop'; run_id: string }
  | { action: 'start'; allow_insecure: boolean; consent: true; generation: number } & AudioInput & Languages

export function translationControl(epoch: string, operation: Operation) {
  const { action, ...payload } = operation
  return api<TranslationStatus>('/api/translation/' + action, {
    ...json({ ...payload, id: crypto.randomUUID(), epoch }), signal: AbortSignal.timeout(5000),
  })
}
