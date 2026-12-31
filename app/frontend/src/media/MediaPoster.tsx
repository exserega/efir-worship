import { mediaUrl, type MediaAsset } from './types'

export function MediaPoster({ file, time = file.options?.poster_time, onSize }: { file: MediaAsset; time?: number | null; onSize?: (w:number,h:number) => void }) {
  if (file.kind === 'image' || (time == null && file.poster)) {
    return <img alt="" draggable={false} loading="lazy"
      onLoad={({currentTarget}) => onSize?.(currentTarget.naturalWidth,currentTarget.naturalHeight)}
      src={file.kind === 'video' ? mediaUrl({ id: file.id }) + '/poster?v=' + (file.source_id ?? file.id) : mediaUrl(file)}/>
  }
  return <video key={time ?? 'default'} src={mediaUrl(file)} muted preload="metadata" playsInline aria-hidden="true"
    onLoadedMetadata={({currentTarget}) => {
      onSize?.(currentTarget.videoWidth,currentTarget.videoHeight)
      if (time != null) currentTarget.currentTime = time
    }}/>
}
