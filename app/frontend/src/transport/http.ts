import { serverText, uiText } from '../i18n.ts'
import type { Command, State } from '../protocol'

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const result = await fetch(path, { cache: 'no-store', ...options })
  if (!result.ok) {
    const body = await result.json().catch(() => null)
    if (typeof body?.detail === 'string' && body.detail.trim()) throw new Error(serverText(body.detail))
    throw new Error(result.status >= 500
      ? uiText("Сервер не выполнил команду. Повторите её.")
      : uiText("Не удалось обработать запрос. Проверьте введённые данные."))
  }
  return result.json()
}

export async function readAudioBuffer(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(uiText("Не удалось прочитать аудиозапись."))
  return response.arrayBuffer()
}

export function getSystemFonts(signal: AbortSignal) {
  return api<string[]>('/api/fonts', { signal })
}

export function getLocalFonts(signal?: AbortSignal) {
  return api<string[]>('/api/fonts/local', { signal })
}

export interface FontFaceInfo {
  name: string
  family: string
  style: string
  weight: number
  italic: boolean
}

export function getFontFaces(signal?: AbortSignal) {
  return api<FontFaceInfo[]>('/api/fonts/faces', { signal })
}

export function uploadFont(file: File) {
  return api<string>('/api/fonts/local', { method: 'POST', body: file })
}

export function json(payload: unknown): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }
}

// При потере ответа повторяем ровно тот же пакет каталога, включая версию плана.
let pendingCatalog: {key:string; request:RequestInit} | undefined

async function sendCatalog(state:State, command:Command) {
  const key = JSON.stringify(command, (name, value) => name === 'entries'
    ? value.map((entry:{external?:string;version?:string}) => entry.external
      ? {external:entry.external, version:entry.version} : entry) : value)
  const attempt = pendingCatalog?.key === key ? pendingCatalog : {
    key, request:json({...command, id:crypto.randomUUID(), epoch:state.epoch, revision:state.revision}),
  }
  try {
    const next = await api<State>('/api/commands',attempt.request)
    pendingCatalog = undefined
    return next
  } catch (error) {
    if (error instanceof TypeError || error instanceof SyntaxError) {
      pendingCatalog = attempt
      if (command.action === 'library' && command.operation.kind === 'clean_songs')
        throw new Error(uiText("Ответ не получен. Повторите исправление с теми же отметками или обновите проверку."))
      throw new Error(uiText("Ответ не получен. Повторите добавление без изменений или сверьте план."))
    }
    pendingCatalog = undefined
    throw error
  }
}

export function sendCommand(state: State, command: Command) {
  if (command.action === 'library' && ['catalog_add','fork_song','save_draft_copy','create_passages','clean_songs'].includes(command.operation.kind))
    return sendCatalog(state,command)
  return api<State>('/api/commands', json({
    ...command, id: crypto.randomUUID(), epoch: state.epoch, revision: state.revision,
  }))
}
