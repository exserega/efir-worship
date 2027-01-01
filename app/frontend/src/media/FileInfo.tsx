import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { Replace } from 'lucide-react'
import { api } from '../transport/http'
import { audioAccept, checkAudio } from './checkMedia'
import { OriginalFile } from './OriginalFile'
import { MediaPoster } from './MediaPoster'
import { mediaUrl, type MediaAsset } from './types'
import type { Options } from './options'

export type Details = {
  path: string
  codec?: string
  fps?: number
  dynamic_range?: string
  pixel_format?: string
  timestamps?: number[]
}

export function useFileDetails(file?: MediaAsset) {
  const [details, setDetails] = useState<Details>()
  useEffect(() => {
    setDetails(undefined)
    if (!file || file.previewUrl) return
    const controller = new AbortController()
    api<Details>(mediaUrl({ id: file.id }) + '/details', { signal: controller.signal })
      .then(setDetails).catch(() => { if (!controller.signal.aborted) setDetails({ path: '' }) })
    return () => controller.abort()
  }, [file?.id, file?.source_id, file?.previewUrl])
  return details
}

export function timecode(time: number, fps?: number) {
  const n = Math.max(0, time)
  const pad = (v: number) => String(v).padStart(2, '0')
  const whole = Math.floor(n)
  const h = Math.floor(n / 3600)
  const seconds = (h ? pad(h) + ':' : '') + pad(Math.floor(n / 60) % 60) + ':' + pad(whole % 60)
  return seconds + (fps ? ';' + pad(Math.floor((n - whole) * fps + .0001)) :
    ',' + String(Math.min(999, Math.floor((n - whole) * 1000 + 1e-7))).padStart(3, '0'))
}

interface Props {
  file: MediaAsset
  options: Options
  dimensions: string
  details?: Details
  capture: () => void
  reset: () => void
  replace: (file: File) => void
}

export function FileInfo({ file, options, dimensions, details, capture, reset, replace }: Props) {
  const picker = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const audio = file.kind === 'audio'
  const video = file.kind === 'video'
  const format = file.content_type === 'audio/mpeg' ? 'MP3' : file.content_type === 'audio/mp4' ? 'M4A' :
    file.content_type.split('/')[1]?.toUpperCase() || '—'
  const fps = details?.fps
  const poster = options.poster_time
  const replaceButton = (
    <div className="cue-replace">
          <button type="button" aria-label={uiText("Заменить файл")} title={uiText("Заменить файл…")}
            className="icon-button" onClick={() => picker.current?.click()}><Replace size={16}/></button>
          <input hidden ref={picker} type="file" accept={audio ? audioAccept : video ? '.mp4,.webm' : '.png,.jpg,.jpeg,.webp'}
            onChange={e => {
              const source = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (!source) return
              setError('')
              if (audio) {
                void checkAudio(source).then(() => replace(source)).catch(err => setError(err.message))
                return
              }
              replace(source)
            }}/>
    </div>
  )
  return <div className="cue-info">
    {file.previewUrl ? <div className="cue-property">
      <span>{uiText("Новый файл")}</span>
      <div className="cue-path"><span className="cue-filename">{file.name}{uiText(" (замена после сохранения)")}</span>
        {replaceButton}</div>
    </div> : <OriginalFile key={file.source_id ?? file.id} file={file} replace={replaceButton}/>}
    {error && <p role="alert">{error}</p>}
    {!audio && <div className="cue-property cue-poster">
      <span>{uiText("Миниатюра")}
        {video && poster != null && <><output>{timecode(poster, fps)}</output>
          <button type="button" onClick={reset}>{uiText("Сбросить")}</button></>}
      </span>
      <div><MediaPoster file={file} time={poster}/>
        {video && <button type="button" className="button" disabled={!dimensions || !options.duration}
          onClick={capture}>{uiText("Установить на текущий кадр")}</button>}
      </div>
    </div>}
    <div className="cue-property">
      <span>{uiText("Подробности")}</span>
      <dl>
        <dt>{uiText("Тип")}</dt><dd>{format}</dd>
        {video && <><dt>{uiText("Длительность")}</dt><dd>{timecode(options.duration, fps)}</dd>
          <dt>{uiText("Кодек")}</dt><dd>{details?.codec?.toUpperCase() || '—'}</dd></>}
        {audio ? <><dt>{uiText("Длительность")}</dt><dd>{options.duration ? timecode(options.duration) : '—'}</dd></> :
          <><dt>{uiText("Размер")}</dt><dd>{dimensions || '—'}</dd></>}
        {video && <><dt>{uiText("Частота кадров")}</dt><dd>{fps ? fps.toFixed(2).replace('.', ',') + uiText(" кадр/с") : '—'}</dd></>}
        {!audio && <><dt>{uiText("Формат")}</dt><dd>{details?.dynamic_range || details?.pixel_format?.toUpperCase() || uiText("Не указан")}</dd></>}
        <dt>{uiText("Объём")}</dt><dd>{(file.size / 1048576).toFixed(2).replace('.', ',')}{uiText(" МиБ")}</dd>
      </dl>
    </div>
    {video && details && !fps && !details.timestamps &&
      <p>{uiText("Нет данных о кадрах. Проверьте доступность ffprobe. Поиск по времени работает.")}</p>}
  </div>
}
