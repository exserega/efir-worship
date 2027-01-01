import { uiText } from '../../i18n.ts'
import { useMemo, useRef, useState } from 'react'
import { mediaUrl, type MediaAsset } from '../../media/types'
import { BackdropPicture, useMediaFiles } from '../TileBackdrop'

// Фон под текстом виден только в редакторе. В план и на экраны ничего не отправляется.
export function useFootage(initial?:MediaAsset, saved?:string) {
  const files = useMediaFiles(true)
  const [id,choose] = useState(saved ?? (initial && initial.kind !== 'audio' ? initial.id : ''))
  const [playing,play] = useState(false)
  const [error,warn] = useState('')
  const video = useRef<HTMLVideoElement>(null)
  const list = useMemo(() => [...files].flatMap(([key,file]) => key === file.id && file.kind !== 'audio' ? [file] : []),[files])
  const file = files.get(id) ?? (id && initial?.id === id ? initial : undefined)
  const picture = file && <div className="hall-picture" aria-hidden="true">
    {file.kind === 'video' ? <video key={file.id} ref={video} src={mediaUrl(file)} muted loop playsInline preload="auto"
      onPlay={() => play(true)} onPause={() => play(false)} onError={() => warn(uiText("Не удалось открыть футаж"))}/>
      : <BackdropPicture file={file}/>}
  </div>
  return {
    id,list,file,picture,playing,error,
    pick(next:string) { choose(next); play(false); warn('') },
    toggle() {
      const node = video.current
      if (!node) return
      if (playing) node.pause()
      else void node.play().catch(() => warn(uiText("Не удалось открыть футаж")))
    },
  }
}
export type Footage = ReturnType<typeof useFootage>
