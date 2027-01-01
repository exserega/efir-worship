import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { api } from '../transport/http'
import { checkMedia } from '../media/checkMedia'
import type { MediaAsset } from '../media/types'
import { mediaUrl } from '../media/types'

export async function importPropMedia(file: File) {
  await checkMedia(file)
  const asset = await api<MediaAsset>('/api/media?' + new URLSearchParams({filename:file.name}), {
    method:'POST', body:file,
  })
  window.dispatchEvent(new CustomEvent('efir-media-imported', {detail:asset}))
  return asset
}

export function PropMedia({ choose }: { choose: (file: MediaAsset) => void }) {
  const [files, set] = useState<MediaAsset[]>([])
  const [busy, wait] = useState(false)
  const [error, report] = useState('')
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const request = new AbortController()
    void api<MediaAsset[]>('/api/media', {signal: request.signal}).then(set).catch(err => {
      if (!request.signal.aborted) report(err.message)
    })
    return () => request.abort()
  }, [])
  async function upload(file?: File) {
    if (!file || busy) return
    wait(true)
    report('')
    try {
      choose(await importPropMedia(file))
    } catch (err) { report((err as Error).message) }
    finally { wait(false) }
  }
  return <div className="prop-media">
    <input hidden type="file" ref={field} accept=".png,.jpg,.jpeg,.webp,.webm,.mp4"
      onChange={e => { void upload(e.target.files?.[0]); e.target.value = '' }}/>
    <button disabled={busy} onClick={() => field.current?.click()}><Upload/>{busy ? uiText("Импорт…") : uiText("Добавить файл")}</button>
    {error && <p role="alert">{error}</p>}
    {files.filter(f => f.kind !== 'audio').map(f => <button key={f.id} title={f.name} disabled={busy} onClick={() => choose(f)}>
      {f.kind === 'image' ? <img src={mediaUrl(f)} alt="" loading="lazy"/> : <span>{uiText("Видео")}</span>}
      <span>{f.name}</span>
    </button>)}
  </div>
}
