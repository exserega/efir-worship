import { uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import { ChevronDown, Image } from 'lucide-react'
import { SlideContent } from '../display/SlideContent'
import { MediaThumbnail } from '../media/MediaBackdrop'
import type { MediaAsset, MediaFit, MediaPlaylist } from '../media/types'
import type { Slide } from '../protocol'
import { api } from '../transport/http'
import { SlideIndicators } from './SlideIndicators'

const modes = { grid: uiText("Прозрачность"), black: uiText("Чёрная подложка"), media: uiText("Назначенный фон") }
type Mode = keyof typeof modes
export type TileBackdrop = ReturnType<typeof useTileBackdrop>

function indexFiles(assets: MediaAsset[], playlists: MediaPlaylist[]) {
  const files = new Map(assets.map(file => [file.id, file]))
  function visit(nodes: MediaPlaylist[]) {
    for (const list of nodes) {
      const first = files.get(list.entries[0]?.asset_id ?? '')
      if (first) files.set('playlist/' + list.id, first)
      visit(list.children)
    }
  }
  visit(playlists)
  return files
}

// Файлы и первые записи плейлистов. Список обновляется вместе с медиатекой.
export function useMediaFiles(active: boolean) {
  const [files, setFiles] = useState(new Map<string, MediaAsset>())
  useEffect(() => {
    if (!active) return
    const request = new AbortController()
    const imported = (event: Event) => {
      const asset = (event as CustomEvent<MediaAsset>).detail
      setFiles(prev => new Map(prev).set(asset.id,asset))
    }
    window.addEventListener('efir-media-imported', imported)
    const options = { signal:request.signal }
    const reload = () => {
      void Promise.all([api<MediaAsset[]>('/api/media', options),
        api<MediaPlaylist[]>('/api/media/playlists', options)]).then(([list, playlists]) => {
        if (!request.signal.aborted) setFiles(indexFiles(list, playlists))
      }).catch(() => {
        if (!request.signal.aborted) setFiles(new Map())
      })
    }
    reload()
    window.addEventListener('efir-media-updated', reload)
    return () => {
      request.abort()
      window.removeEventListener('efir-media-updated', reload)
      window.removeEventListener('efir-media-imported', imported)
    }
  }, [active])
  return files
}

export function useTileBackdrop(connected: boolean) {
  const [mode, setMode] = useState<Mode>(() => {
    const stored = localStorage.getItem('efir-tile-backdrop')
    return stored === 'black' || stored === 'media' ? stored : 'grid'
  })
  const files = useMediaFiles(connected)
  return { mode, files, setMode }
}

export function BackdropPicture({ file, fit = file.options?.fit ?? 'blur' }: { file: MediaAsset; fit?: MediaFit }) {
  return <div className="tile-poster" data-fit={fit}><MediaThumbnail file={file} fit={fit}/></div>
}

export function TileBackdropPicker({ mode, setMode }: TileBackdrop) {
  return <label className="tile-backdrop" title={uiText("Подложка миниатюр · ") + modes[mode]}>
    {mode === 'media' ? <Image size={15}/> : <i data-mode={mode}/>}
    <ChevronDown size={11}/>
    <select aria-label={uiText("Подложка миниатюр")} value={mode} onChange={event => {
      const next = event.target.value as Mode
      setMode(next)
      localStorage.setItem('efir-tile-backdrop', next)
    }}>
      {Object.entries(modes).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
    </select>
  </label>
}

export function TileVisual({ item, styled, backdrop }: { item:Slide; styled:boolean; backdrop:TileBackdrop }) {
  const id = item.actions?.media
  const file = backdrop.mode === 'media' && id && item.view?.audience !== 'slide' ? backdrop.files.get(id) : undefined
  const transparent = item.kind === 'song' && (!item.style?.theme || ['black','original'].includes(item.style.theme))
  return <div className={'tile-visual' + (file ? ' has-background' : '')}
    data-transparent={transparent && backdrop.mode !== 'black'}>
    {file && <BackdropPicture file={file}/>}
    {(!file || item.view?.audience !== 'media') && <SlideContent material={item} styled={styled}/>}
    <SlideIndicators item={item}/>
  </div>
}
