import { Film, Folder, Images, Layers, ListVideo, Plus, X } from 'lucide-react'
import { MediaPlaylistTree } from './MediaPlaylistTree'
import type { MediaPlaylist } from './types'
import { useState } from 'react'
import type { MediaAsset, MediaCollection } from './types'

export const mediaViews = [
  { id: 'all', label: 'Все файлы', Icon: Layers },
  { id: 'video', label: 'Футажи', Icon: Film },
  { id: 'image', label: 'Изображения', Icon: Images },
] as const

export function MediaCollections({ files, collections, playlists, view, busy, onView, onCreate }: {
  files: MediaAsset[]
  playlists: MediaPlaylist[]
  collections: MediaCollection[]
  view: string
  busy: boolean
  onView: (view: string) => void
  onCreate: (name: string) => Promise<boolean>
}) {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  return <nav className="media-collections" aria-label="Коллекции медиа">
    {playlists.length > 0 && <><div className="media-collection-heading"><h3 className="playlist-heading"><ListVideo size={17} /> Плейлисты</h3></div>
      <MediaPlaylistTree nodes={playlists} selected={view} onSelect={onView} /></>}
    <div className="media-collection-views">
      {mediaViews.map(({ id, label, Icon }) => <button className="catalog-row" key={id} aria-pressed={view === id}
        type="button" onClick={() => onView(id)}><Icon size={14} /><span>{label}</span>
        <small>{id === 'all' ? files.length : files.filter((file) => file.kind === id).length}</small></button>)}
    </div>
    <div className="media-collection-heading"><h3>Коллекции</h3>
      <button type="button" className="icon-button" aria-label={creating ? 'Отменить создание' : 'Новая коллекция'}
        title={creating ? 'Отмена' : 'Новая коллекция'} onClick={() => setCreating(!creating)}>
        {creating ? <X size={14} /> : <Plus size={14} />}</button>
    </div>
    {creating && <form className="media-collection-form" onSubmit={async (event) => {
      event.preventDefault()
      if (await onCreate(name)) { setName(''); setCreating(false) }
    }}>
      <input aria-label="Название коллекции" autoFocus required placeholder="Название" value={name} maxLength={80}
        onChange={(event) => setName(event.currentTarget.value)} />
      <button className="button" disabled={busy || !name.trim()}>Создать</button>
    </form>}
    {collections.map((collection) => <button type="button" key={collection.id} className="catalog-row" data-media-view={collection.id} title={collection.name}
      aria-pressed={view === collection.id} onClick={() => onView(collection.id)}>
      <Folder size={14} /><span>{collection.name}</span><small>{collection.asset_ids.length}</small>
    </button>)}
  </nav>
}
