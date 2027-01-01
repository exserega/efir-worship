import { uiText } from '../i18n.ts'
import './shelf-controls.css'
import { MediaTile } from './MediaTile'
import { MediaMenu } from './MediaMenu'
import { MediaInspector } from './MediaInspector'
import { useMediaActions } from './useMediaActions'
import { shortScaling } from './options'
import { moveTileFocus } from './tileKeys'
import { ClipboardPaste, Film, FolderPlus, Grid2X2, Layers, Layers2, List, Search, Upload, X } from 'lucide-react'
import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, DragEvent } from 'react'
import { useTileReorder } from '../presentation/useTileReorder'
import { dragMedia } from '../presentation/PlanPlayback'
import { LibraryWidth } from '../presentation/DeskLayout'
import { PaneSplit } from '../presentation/PaneSplit'
import { api, json } from '../transport/http'
import { uploadMedia } from '../transport/mediaOrigins'
import { findPlaylist } from './MediaPlaylistTree'
import { checkMedia } from './checkMedia'
import { MediaCollections, mediaViews } from './MediaCollections'
import type { MediaAsset, MediaCollection, MediaCue, MediaFit, MediaPlaylist } from './types'

interface Props {
  visible: boolean
  canSend: boolean
  sending: boolean
  cue?: MediaCue | null
  live?: ReadonlyMap<string, string[]>
  destinations: string
  onBackground: (id: string | null, fit?: MediaFit, clip?: boolean, view?: string, entry?: string, follow?: string) => void
  onClose: () => void
}

export function MediaShelf({ visible, canSend, sending, cue, live, destinations, onBackground, onClose }: Props) {
  const libraryWidth = useContext(LibraryWidth)
  const canClear = Boolean(cue)
  const field = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<MediaAsset[]>([])
  const [collections, setCollections] = useState<MediaCollection[]>([])
  const [playlists, setPlaylists] = useState<MediaPlaylist[]>([])
  const [view, setView] = useState('initial')
  const [listView, setListView] = useState(false)
  const [striped, setStriped] = useState(() => localStorage.getItem('efir-media-pattern') === 'stripes')
  const [editingCollections, setEditingCollections] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [chosen, setChosen] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [fit, setFit] = useState<MediaFit>('blur')
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [dropFiles, setDropFiles] = useState(false)
  const [thumbWidth, setThumbWidth] = useState(() => {
    const stored = Number(localStorage.getItem('efir-media-width'))
    return stored >= 100 && stored <= 260 ? stored : 154
  })
  const [error, setError] = useState('')

  useEffect(() => {
    if (!visible) return
    const request = new AbortController()
    setLoading(true)
    setError('')
    const options = { signal: request.signal }
    void Promise.all([api<MediaAsset[]>('/api/media', options), api<MediaCollection[]>('/api/media/collections', options), api<MediaPlaylist[]>('/api/media/playlists', options)]).then(([data, folders, lists]) => {
      if (request.signal.aborted) return
      setFiles(data)
      setCollections(folders)
      setPlaylists(lists)
      setView((current) => current === 'initial' ? lists.find((list) => list.entries.length)?.id ?? 'all' : current)
    }).catch((failure: Error) => {
      if (!request.signal.aborted) setError(failure.message)
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false)
    })
    return () => request.abort()
  }, [visible])

  useEffect(() => {
    function imported(event: Event) {
      const file = (event as CustomEvent<MediaAsset>).detail
      setFiles(list => [file, ...list.filter(entry => entry.id !== file.id)])
    }
    window.addEventListener('efir-media-imported', imported)
    return () => window.removeEventListener('efir-media-imported', imported)
  }, [])

  const activeCollection = collections.find((collection) => collection.id === view)

  async function upload(selection: FileList | null, destination = view) {
    const collection = collections.find((item) => item.id === destination)
    const targetList = findPlaylist(playlists, destination)
    if (!selection || uploading) return
    setUploading(true)
    setError('')
    const errors: string[] = []
    try {
      for (const file of Array.from(selection)) {
        try {
          await checkMedia(file)
          const query = new URLSearchParams({ filename: file.name })
          if (collection) query.set('collection', collection.id)
          if (targetList) query.set('playlist', targetList.id)
          const item = await uploadMedia(query, file)
          window.dispatchEvent(new CustomEvent('efir-media-imported', { detail:item }))
          if (collection) setCollections((current) => current.map((c) => c.id === collection.id
            ? { ...c, asset_ids: [...c.asset_ids, item.id] } : c))
          if (!collection && !targetList && destination !== 'all') setView(item.kind)
          setQuery('')
          setChosen(item.id)
        } catch (failure) {
          errors.push(file.name + ' — ' + (failure as Error).message)
        }
      }
      if (targetList) setPlaylists(await api<MediaPlaylist[]>('/api/media/playlists'))
    } catch (failure) {
      errors.push((failure as Error).message)
    } finally {
      setUploading(false)
      setError(errors.join(' '))
      if (field.current) field.current.value = ''
    }
  }

  async function createCollection(name: string) {
    setEditingCollections(true)
    setError('')
    try {
      const collection = await api<MediaCollection>('/api/media/collections', json({ name }))
      setCollections((current) => [...current, collection].sort((left, right) => left.name.localeCompare(right.name, 'ru')))
      setView(collection.id)
      setQuery('')
      return true
    } catch (failure) {
      setError((failure as Error).message)
      return false
    } finally { setEditingCollections(false) }
  }

  async function toggleMembership(collection: MediaCollection, asset: MediaAsset, included: boolean) {
    setEditingCollections(true)
    setError('')
    try {
      setCollections(await api<MediaCollection[]>(`/api/media/collections/${collection.id}/membership`, json({ asset_id: asset.id, included })))
    } catch (failure) {
      setError((failure as Error).message)
    } finally { setEditingCollections(false) }
  }

  const searchTerm = query.trim().toLowerCase()
  const playlist = findPlaylist(playlists, view)
  const assets = useMemo(() => new Map(files.map((asset) => [asset.id, asset])), [files])
  const viewFiles = activeCollection ? activeCollection.asset_ids.flatMap((id) => assets.get(id) ?? [])
    : files.filter((file) => view === 'all' || file.kind === view)
  const rows = playlist
    ? playlist.entries.map((entry, i) => ({ key: entry.key, number: i + 1, file: assets.get(entry.asset_id ?? ''), name: entry.name, issue: entry.issue }))
    : viewFiles.map((file, i) => ({ key: file.id, number: i + 1, file, name: file.name, issue: null }))

  async function place(moving: string, anchor: string, after: boolean) {
    const scope = playlist ? 'playlist/' + view : activeCollection ? 'collection/' + view : 'all'
    setEditingCollections(true)
    setError('')
    try {
      await api('/api/media/order', json({ view: scope, moving, anchor, after }))
      if (playlist) setPlaylists(await api<MediaPlaylist[]>('/api/media/playlists'))
      else if (activeCollection) setCollections(await api<MediaCollection[]>('/api/media/collections'))
      else setFiles(await api<MediaAsset[]>('/api/media'))
    } catch (failure) { setError((failure as Error).message) }
    finally { setEditingCollections(false) }
  }

  const tileDrag = useTileReorder(view, !listView, place)
  function targetView(event: DragEvent) {
    return (event.target as HTMLElement).closest<HTMLElement>('[data-media-view]')?.dataset.mediaView
  }

  async function drop(event: DragEvent) {
    setDropFiles(false)
    const target = targetView(event)
    if (event.dataTransfer.types.includes('Files')) {
      event.preventDefault()
      await upload(event.dataTransfer.files, target ?? view)
      return
    }
    if (!target || target === view) return
    const asset = rows.find((row) => row.key === event.dataTransfer.getData('application/x-efir-tile'))?.file
    if (!asset) return
    event.preventDefault()
    setError('')
    try {
      const collection = collections.find((c) => c.id === target)
      if (collection) await toggleMembership(collection, asset, true)
      else setPlaylists(await api<MediaPlaylist[]>('/api/media/playlists/' + target + '/assets/' + asset.id, { method: 'POST' }))
    } catch (failure) { setError((failure as Error).message) }
  }

  const scope = playlist ? 'playlist/' + view : activeCollection ? 'collection/' + view : view
  async function reload() {
    const [data, folders, lists] = await Promise.all([api<MediaAsset[]>('/api/media'),
      api<MediaCollection[]>('/api/media/collections'), api<MediaPlaylist[]>('/api/media/playlists')])
    setFiles(data)
    setCollections(folders)
    setPlaylists(lists)
    window.dispatchEvent(new Event('efir-media-updated'))
  }
  const actions = useMediaActions(scope, reload, setChosen, setError, sending || uploading || editingCollections, visible)
  const filtered = rows.filter((row) => row.name.toLowerCase().includes(searchTerm))
  const selected = filtered.find((row) => row.key === chosen)?.file
  const [override, setOverride] = useState<MediaFit>()
  const currentFit = override ?? selected?.options?.fit ?? fit
  useEffect(() => { setOverride(undefined) }, [chosen, selected?.options, view])
  // Повторное нажатие снимает файл. Если его настройки или масштаб изменились, оно применяет их.
  function removes(file: MediaAsset, key: string) {
    if (cue?.asset.id !== file.id) return false
    const restyled = chosen === key && override && override !== cue.fit
    return !restyled && JSON.stringify(cue.asset.options ?? null) === JSON.stringify(file.options ?? null)
  }
  function take(file: MediaAsset, key: string) {
    setChosen(key)
    if (removes(file, key)) onBackground(null)
    else onBackground(file.id, chosen === key ? currentFit : file.options?.fit ?? fit,
      file.options?.foreground, scope, key, actions.links[key] ?? '')
  }
  const empty = !files.length && !collections.length && !playlists.length && !canClear && !query && !error
  const closeShelf = <button type="button" className="icon-button media-collapse" title={uiText("Свернуть медиатеку")}
        aria-label={uiText("Свернуть медиатеку")} onClick={onClose}><X size={16} /></button>
  const shelfBar = (
    <div className="media-shelf-bar">
      <h2 id="media-heading">{uiText("Мультимедиа")}</h2>
      <div className="media-shelf-tools">
        <input id="import-visual-files" ref={field} type="file" multiple hidden
          accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,.png,.jpg,.jpeg,.webp,.mp4,.webm"
          onChange={(event) => void upload(event.currentTarget.files)} />
        <button type="button" className="icon-button media-import" disabled={uploading || loading}
          aria-label={uploading ? uiText("Загрузка…") : uiText("Добавить файлы")} title={uiText("Добавить файлы")} onClick={() => field.current?.click()}>
          <Upload size={15} /> {uploading ? uiText("Загрузка…") : <span>{uiText("Добавить файлы")}</span>}
        </button>
        {empty && <button className="button media-expand" type="button" aria-expanded={expanded}
          onClick={() => setExpanded(value => !value)}>
          {expanded ? uiText("Свернуть до строки") : uiText("Развернуть медиатеку")}
        </button>}
      </div>
      {empty && closeShelf}
    </div>
  )
  return <section id="media-shelf" className="media-shelf" data-file-drop={dropFiles}
    data-pattern={striped ? 'stripes' : 'checker'}
    data-compact={empty && !expanded}
    onDragOver={(event) => {
      if (event.dataTransfer.types.includes('Files')) {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDropFiles(true)
      } else if (targetView(event) && event.dataTransfer.types.includes('application/x-efir-tile')) {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }
    }}
    onDragLeave={(event) => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDropFiles(false) }}
    onDrop={(event) => void drop(event)} aria-labelledby="media-heading" hidden={!visible}>
    {actions.menu && <MediaMenu actions={actions} rows={rows} fit={currentFit}/>}
    {actions.dialog && <MediaInspector actions={actions} rows={rows} fit={fit} scope={scope}/>}
    {empty && shelfBar}

    {error && <p className="media-feedback" role="alert">{error}</p>}
    <PaneSplit className="media-split" id="media-navigation" label={uiText("Ширина коллекций медиатеки")}
      columns defaultSize={libraryWidth} minFirst={154} minRest={230}
      first={<>{!empty && shelfBar}<MediaCollections playlists={playlists} files={files} collections={collections} view={view} busy={actions.saving || editingCollections || uploading || loading}
        onView={(next) => { if (!actions.saving) { setView(next); setQuery('') } }} onCreate={createCollection} /></>}
      rest={<div className="media-results">
    <div className="media-files-heading">{playlist && <span>{uiText("Плейлисты ›")}</span>}<h3>{playlist?.name ?? activeCollection?.name ?? mediaViews.find((item) => item.id === view)?.label ?? uiText("Файлы")}</h3>
      <span className="media-destinations">{destinations ? uiText("Выходы: ") + destinations : uiText("Предпросмотр")}{selected && uiText(" | Выбрано: ") + selected.name}</span>
      <span>{filtered.length}</span>
      {actions.clipboard && <>
        <button className="button media-paste" type="button" disabled={actions.saving || sending}
          title={uiText("Вставить в конец · ") + actions.clipboard.name} onClick={actions.paste}>
          <ClipboardPaste size={14}/><span>{uiText("Вставить в конец")}</span></button>
        <button type="button" className="icon-button" aria-label={uiText("Очистить буфер медиатеки")}
          onClick={actions.cancelCut}><X size={14}/></button>
      </>}
      {!empty && closeShelf}
    </div>
    <div tabIndex={0} onContextMenu={e => e.preventDefault()} onKeyDown={e => {
      if (e.target === e.currentTarget && e.ctrlKey && e.code === 'KeyV') {
        e.preventDefault()
        actions.paste()
      }
      moveTileFocus(e)
    }} className={'media-strip' + (listView ? ' media-list' : '')} style={{ '--thumb-width': thumbWidth + 'px' } as CSSProperties} aria-label={uiText("Медиафайлы")}>
      {filtered.map(({ file, name, key, number, issue }) => file ? <MediaTile key={key} {...{file,name,number}}
        fit={chosen === key ? currentFit : file.options?.fit ?? fit} list={listView} follows={Boolean(actions.links[key])}
        selected={chosen === key} active={cue?.asset.id === file.id} removes={removes(file, key)} routes={live?.get(file.id)}
        disabled={sending || actions.saving} take={() => take(file, key)}
        handlers={{ ...tileDrag(key, !sending && !editingCollections && !uploading, data => dragMedia(data,file)),
          ...actions.handlers({ key, name, file }) }}/>
        : <div key={key} {...tileDrag(key, !editingCollections && !uploading)} className="media-tile media-missing" title={issue ?? uiText("Файл недоступен")}>
          <span className="media-thumb">{uiText("Недоступно")}</span><span className="media-name"><b>{number}</b>{name}</span></div>)}
      {!filtered.length && <p className="muted media-empty">{loading ? uiText("Загружаем медиатеку…") : query.trim()
        ? uiText("Нет файлов по этому запросу.") : activeCollection ? uiText("Добавьте файлы в эту коллекцию.") : uiText("Здесь появятся импортированные файлы.")}</p>}
    </div></div>} />
    <div className="media-shelf-footer">
      <div className="media-send-actions">
        {selected && collections.length > 0 && <details className="media-memberships" key={selected.id}>
          <summary className="button"><FolderPlus size={14} />{uiText(" Коллекции")}</summary>
          <div className="media-membership-list">
            {collections.map((collection) => <label key={collection.id}>
              <input type="checkbox" checked={collection.asset_ids.includes(selected.id)} disabled={editingCollections || uploading}
                onChange={(event) => void toggleMembership(collection, selected, event.currentTarget.checked)} /> {collection.name}
            </label>)}
          </div>
        </details>}
        <label className="media-fit">{uiText("Масштаб ")}<select aria-label={uiText("Масштаб фона")} value={currentFit}
          onChange={(event) => {
            setFit(event.currentTarget.value as MediaFit)
            setOverride(event.currentTarget.value as MediaFit)
          }}>
          {Object.entries(shortScaling).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <button className="button" type="button" disabled={!selected || !canSend || sending}
          onClick={() => selected && onBackground(selected.id, currentFit, false, scope, chosen!, actions.links[chosen!] ?? '')}><Layers size={15} />{uiText(" Показать фоном")}</button>
        {selected?.kind === 'video' && <button className="button" type="button" disabled={!canSend || sending}
          title={uiText("Показать вместо слайда с настройками видео.")}
          onClick={() => onBackground(selected.id, currentFit, true, scope, chosen!, actions.links[chosen!] ?? '')}><Film size={15} />{uiText(" Показать ролик")}</button>}
        <button className="button" type="button" disabled={!canClear || sending}
          onClick={() => onBackground(null)}><Layers2 size={15} /> {cue?.clip ? cue.asset.kind === 'video' ? uiText("Снять ролик") : uiText("Снять кадр") : uiText("Снять фон")}</button>
      </div>
        <label className="deck-search media-search">
          <Search size={14} />
          <input type="search" aria-label={uiText("Найти медиафайл")} placeholder={uiText("Фильтр")} title={uiText("Найти файл")} value={query}
            onChange={(event) => setQuery(event.currentTarget.value)} />
        </label>
      <div className="media-view-controls">
      {!listView && <button className="icon-button media-pattern" type="button"
        aria-label={uiText("Полосы под миниатюрами медиа")} aria-pressed={striped}
        title={striped ? uiText("Фон миниатюр · Полосы. Включить шахматку") : uiText("Фон миниатюр · Шахматка. Включить полосы")}
        onClick={() => {
          setStriped(!striped)
          localStorage.setItem('efir-media-pattern', striped ? 'checker' : 'stripes')
        }} />}
      <button className="icon-button" type="button" title={uiText("Плитки медиа")} aria-label={uiText("Плитки медиа")} aria-pressed={!listView}
        onClick={() => setListView(false)}><Grid2X2 size={14} /></button>
      <button className="icon-button" type="button" title={uiText("Список медиа")} aria-label={uiText("Список медиа")} aria-pressed={listView}
        onClick={() => setListView(true)}><List size={15} /></button>
      {!listView && <input type="range" className="thumbnail-zoom" aria-label={uiText("Размер миниатюр медиа")} min="100" max="260" value={thumbWidth} onChange={(event) => { setThumbWidth(Number(event.target.value)); localStorage.setItem('efir-media-width', event.target.value) }} />}
      </div>
    </div>
  </section>
}
