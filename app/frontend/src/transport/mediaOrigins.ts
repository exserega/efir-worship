import { uiText } from '../i18n.ts'
import { mediaUrl, type MediaAsset } from '../media/types'
import { api } from './http'

interface Host extends EventTarget {
  postMessage: (message: string) => void
  postMessageWithAdditionalObjects: (message: string, files: File[]) => void
}
export type Original = { path?: string; available: boolean; error?: string }
const host = (window as Window & { chrome?: { webview?: Host } }).chrome?.webview
export const canLocate = typeof host?.postMessageWithAdditionalObjects === 'function'

export function originalFile(id: string, action: 'read' | 'show' | 'link', file?: File): Promise<Original> {
  if (!canLocate || !host) return Promise.resolve({ available: false })
  return new Promise(resolve => {
    const request = crypto.randomUUID()
    const message = 'media-origin:' + action + ':' + id + ':' + request
    const timeout = window.setTimeout(failed, 5000)
    function finish(result: Original) {
      window.clearTimeout(timeout)
      host?.removeEventListener('message', receive)
      resolve(result)
    }
    function failed() {
      finish({ available: false, error: uiText("Путь недоступен. Проверьте подключение диска и версию пульта.") })
    }
    function receive(event: Event) {
      const reply = (event as MessageEvent).data
      if (reply?.mediaOrigin === request) finish(reply.result)
    }
    host.addEventListener('message', receive)
    try {
      if (file) host.postMessageWithAdditionalObjects(message, [file])
      else host.postMessage(message)
    } catch { failed() }
  })
}

export async function uploadMedia(params: URLSearchParams, file: File) {
  const asset = await api<MediaAsset>('/api/media?' + params, { method: 'POST', body: file })
  // Сбой записи пути не отменяет состоявшийся импорт.
  if (canLocate) await originalFile(asset.id, 'link', file)
  return asset
}

// Сравниваем только при ручном уточнении. Не загружаем весь ролик в память.
export async function sameRecording(asset: MediaAsset, file: File, signal: AbortSignal) {
  if (file.size !== asset.size) return false
  const response = await fetch(mediaUrl(asset), { signal })
  const reader = response.body?.getReader()
  if (!response.ok || !reader) throw new Error(uiText("Не удалось прочитать копию в «Эфире»."))
  let start = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) return start === file.size
      const end = start + value.length
      const data = new Uint8Array(await file.slice(start, end).arrayBuffer())
      if (value.some((byte, i) => data[i] !== byte)) return false
      start = end
    }
  } finally {
    await reader.cancel()
  }
}
