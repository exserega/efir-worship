import { closingQuote, uiText } from '../i18n.ts'
import { AudioLines, Music2, Pause, Repeat, Search, SkipForward, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { PaneSplit } from '../presentation/PaneSplit'
import { dragMedia } from '../presentation/PlanPlayback'
import { api } from '../transport/http'
import { uploadMedia } from '../transport/mediaOrigins'
import { audioAccept, audioTypes, checkAudio } from './checkMedia'
import type { MediaAsset, MediaPlaylist, MusicState } from './types'
import { useMediaActions } from './useMediaActions'
import { EffectStatus } from './AudioPlayer'
import { PlayingMark } from './PlayerControls'
import { AudioMenu } from './MediaMenu'
import { MediaInspector } from './MediaInspector'
import type { Row } from './options'
import type { useAudioQueue } from './useAudioQueue'
import { AudioFolders, folderPaths, startTrackDrag } from './AudioFolders'
import { changeFolders, type FolderEdit } from '../transport/audioFolders'
import './audio-drop.css'
import './audio-menu.css'

function flatten(groups: MediaPlaylist[]): MediaPlaylist[] {
  return groups.flatMap(group => [group, ...flatten(group.children)])
}

export function library(signal?: AbortSignal) {
  return Promise.all([
    api<MediaAsset[]>('/api/media?scope=audio', { signal }),
    api<MediaPlaylist[]>('/api/media/playlists?scope=audio', { signal }).then(flatten),
  ])
}

export function trackRows(assets: MediaAsset[], group?: MediaPlaylist) {
  const byId = new Map(assets.map(a => [a.id, a]))
  const entries = group ? group.entries : assets.map(a => ({ key:a.id, asset_id:a.id, name:a.name, duration:null, issue:null }))
  return entries.map(row => ({ ...row, file: row.asset_id ? byId.get(row.asset_id) : undefined }))
}

function trackDuration(row: Row & { duration?: number | null }) {
  const options = row.file?.options
  return options?.duration ? ((options.stop || options.duration) - options.start) / options.rate : row.duration
}

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function AudioDock({ split, visible, queue, musicState, stopMusic, onSelect }: {
  musicState: MusicState; stopMusic?: () => void
  split: boolean; visible: boolean; queue: ReturnType<typeof useAudioQueue>; onSelect: (view: string, rows: Row[]) => void
}) {
  const field = useRef<HTMLInputElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const busy = useRef(false)
  const dragTimer = useRef(0)
  const pending = useRef<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [progress, setProgress] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [assets, setAssets] = useState<MediaAsset[]>([])
  const [groups, setGroups] = useState<MediaPlaylist[]>([])
  const [folder, setFolder] = useState(() => {
    try { return localStorage.getItem('efir.audio.folder') ?? '' } catch { return '' }
  })
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const group = groups.find(g => g.id === folder)
  const view = group ? 'audio/' + group.id : 'audio'
  const actions = useMediaActions(view, async () => {
    const [data, playlists] = await library()
    setAssets(data)
    setGroups(playlists)
    queue.refresh(view, trackRows(data, playlists.find(g => g.id === folder)), data)
  }, () => {}, setError, loading || editing || !!progress, visible)
  const target = actions.menu ?? actions.dialog?.target

  function choose(id: string) {
    if (list.current) list.current.scrollTop = 0
    setFolder(id)
    setQuery('')
    setError('')
    setNotice('')
    try { localStorage.setItem('efir.audio.folder', id) } catch { /* До закрытия пульта. */ }
  }

  async function updateFolders(edit: FolderEdit) {
    if (busy.current || actions.saving || loading) return false
    busy.current = true
    setEditing(true)
    setError('')
    try {
      const updated = flatten(await changeFolders(edit))
      setGroups(updated)
      const created = updated.find(node => !groups.some(old => old.id === node.id))
      const playing = queue.track?.view
      if (playing?.startsWith('audio/')) {
        const source = updated.find(node => 'audio/' + node.id === playing)
        queue.refresh(playing, source ? trackRows(assets, source) : [], assets)
      }
      if (created) choose(created.id)
      else if (group && !updated.some(node => node.id === group.id)) choose('all')
      if (edit.target && ['add', 'move'].includes(edit.action)) {
        const destination = updated.find(node => node.id === edit.target)
        setNotice((edit.action === 'add' ? uiText("Добавлено") : uiText("Перемещено")) + uiText(" в «") + destination?.name + closingQuote)
      }
      return true
    } catch (failure) {
      if (['create', 'delete', 'rename', 'duplicate'].includes(edit.action)) throw failure
      setError((failure as Error).message)
      return false
    } finally {
      busy.current = false
      setEditing(false)
    }
  }

  useEffect(() => {
    if (!visible || busy.current) return
    const request = new AbortController()
    setLoading(true)
    void library(request.signal).then(([data, playlists]) => {
      if (request.signal.aborted) return
      setAssets(data)
      setGroups(playlists)
      setFolder(previous => previous === 'all' || playlists.some(g => g.id === previous)
        ? previous : playlists[0]?.id || 'all')
      setError('')
    }).catch((failure: Error) => {
      if (!request.signal.aborted) setError(failure.message)
    }).finally(() => {
      if (!request.signal.aborted) setLoading(false)
    })
    return () => request.abort()
  }, [visible])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 5000)
    return () => clearTimeout(timer)
  }, [notice])

  useEffect(() => {
    setDragging(false)
    if (!visible) return
    // При промахе мимо панели браузер не должен открыть файл вместо пульта.
    const guard = (event: globalThis.DragEvent) => {
      if (!event.dataTransfer?.types.includes('Files') || event.defaultPrevented) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'none'
      setDragging(false)
    }
    window.addEventListener('dragover', guard)
    window.addEventListener('drop', guard)
    return () => {
      clearTimeout(dragTimer.current)
      window.removeEventListener('dragover', guard)
      window.removeEventListener('drop', guard)
    }
  }, [visible])

  useEffect(() => {
    if (visible && !loading && pending.current.length) {
      const files = pending.current
      pending.current = []
      void upload(files)
    }
  }, [loading, visible])

  async function upload(files: File[]) {
    if (loading || !visible) {
      pending.current.push(...files)
      return
    }
    if (busy.current || actions.saving) {
      setError(uiText("Дождитесь завершения загрузки и перенесите файлы ещё раз."))
      return
    }
    if (!files.length) {
      setError(uiText("Перенесите аудиофайлы из папки или выберите их кнопкой импорта."))
      return
    }
    busy.current = true
    setError('')
    setNotice('')
    const errors: string[] = []
    const added: MediaAsset[] = []
    try {
      for (const [index, file] of files.entries()) {
        setProgress(uiText("Импорт · ") + (index + 1) + uiText(" из ") + files.length)
        try {
          const seconds = await checkAudio(file)
          const params = new URLSearchParams({ filename: file.name, scope: 'audio' })
          if (seconds <= 604800) params.set('audio_duration', String(seconds))
          if (group) params.set('playlist', group.id)
          added.push(await uploadMedia(params, file))
        } catch (failure) {
          const message = failure instanceof TypeError ? uiText("Нет связи. Повторите импорт.") : (failure as Error).message
          errors.push(file.name + ' — ' + message)
        }
      }
      if (added.length) {
        setQuery('')
        setNotice(uiText("Добавлено · ") + added.length)
        setAssets(current => [...added.slice().reverse(), ...current])
        if (group) {
          const entries = added.map(track => ({ key: track.id, name: track.name, asset_id: track.id, issue: null }))
          setGroups(current => current.map(g => g.id === group.id ? { ...g, entries: [...g.entries, ...entries] } : g))
        }
        requestAnimationFrame(() => {
          if (list.current) list.current.scrollTop = group ? list.current.scrollHeight : 0
        })
      }
    } finally {
      busy.current = false
      setProgress('')
      if (errors.length) setError(errors.join(' '))
    }
  }

  function drag(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    event.dataTransfer.dropEffect = busy.current ? 'none' : 'copy'
    clearTimeout(dragTimer.current)
    dragTimer.current = window.setTimeout(() => setDragging(false), 1000)
    setDragging(true)
  }

  function drop(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.stopPropagation()
    setDragging(false)
    clearTimeout(dragTimer.current)
    // DataTransfer доступен только во время события drop.
    void upload(Array.from(event.dataTransfer.files))
  }

  const rows = trackRows(assets, group)
  const filtered = rows.filter(row => row.name.toLowerCase().includes(query.trim().toLowerCase()))
  const durations = split ? filtered.map(trackDuration) : []
  const total = durations.every(Boolean) ? durations.reduce<number>((sum, value) => sum + (value ?? 0), 0) : 0
  const folders = <AudioFolders inline={split} groups={groups} total={assets.length} current={group}
    select={choose} disabled={loading || !!progress || actions.saving || editing}
    protectedMode={actions.protectedMode} save={updateFolders}/>
  const tracks = <>
    <div className="dock-heading">
      <h3>{split ? uiText("Записи") : uiText("Аудио")}
        <span>{query.trim() ? filtered.length + uiText(" из ") : ''}{rows.length}</span>
        {total > 0 && <span title={uiText("Общая длительность записей")}>· {clock(total)}</span>}
      </h3>
      {!split && folders}
      <input id="import-audio-files" type="file" ref={field} hidden multiple accept={audioAccept}
        onChange={e => {
          const files = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (files.length) void upload(files)
        }}/>
      <button className="icon-button" aria-label={uiText("Импортировать аудио")} title={uiText("Добавить дорожки · ") + audioTypes}
        disabled={loading || !!progress || actions.saving || editing} onClick={() => field.current?.click()}><Upload size={15}/></button>
    </div>
    {(progress || notice || actions.saving) && <div className="audio-list-count" role="status">
      <span>{progress || (actions.saving ? uiText("Сохранение…") : notice)}</span>
    </div>}
    {(error || queue.error) && <p className="audio-import-error" role="alert">{error || queue.error}</p>}
    <div className="audio-tracks" ref={list}>
      {!rows.length && !loading && !error && <div className="audio-drop-hint">
        <span>{uiText("Перетащите аудиофайлы сюда")}</span><small>{audioTypes}</small>
      </div>}
      {!!rows.length && !filtered.length && <div className="audio-no-match">
        {uiText("Ничего не найдено")}
        <button type="button" onClick={() => {
          setQuery('')
          search.current?.focus()
        }}>{uiText("Сбросить фильтр")}</button>
      </div>}
      {filtered.map(row => {
        const options = row.file?.options
        const Icon = options?.sound_effect ? AudioLines : Music2
        const duration = trackDuration(row)
        const current = queue.track?.key === row.key && queue.track.view === view && !queue.track.removed
        const effect = queue.effects.some(cue => cue.key === row.key && cue.view === view && !cue.removed)
        const starting = current && musicState === 'starting'
        const playing = effect || (current && musicState === 'playing')
        const paused = !playing && current && musicState === 'paused'
        return <button type="button" className="catalog-row" key={row.key} disabled={!row.file}
          draggable={!!row.file} onDragStart={e => {
            if (!row.file) return
            e.dataTransfer.effectAllowed = 'copyMove'
            startTrackDrag(e, group?.id ?? '', row.key, row.file.id)
            dragMedia(e.dataTransfer,row.file)
          }}
          {...row.file && actions.handlers(row)} data-target={target?.row.key === row.key}
          title={row.issue ?? row.name}
          aria-description={starting ? uiText("Запуск") : playing ? effect ? uiText("Звучит эффект") : uiText("Играет") : paused ? uiText("Пауза") : undefined}
          aria-pressed={starting || playing || paused} data-playing={playing}
          onClick={() => onSelect(view, rows.slice(rows.indexOf(row)))}>
          {playing ? <PlayingMark/> : paused ? <Pause size={14} aria-label={uiText("Пауза")}/> :
            <Icon size={14} aria-label={options?.sound_effect ? uiText("Звуковой эффект") : uiText("Аудиодорожка")}/>}
          <span>{row.name}</span>
          <small>{options?.audio_playback === 'loop' ? <Repeat size={13} aria-label={uiText("Повтор")}/> :
            !options?.sound_effect && options?.audio_playback === 'next' && <SkipForward size={13} aria-label={uiText("Следующая дорожка")}/>}
            {duration ? clock(duration) : ''}</small>
        </button>
      })}
    </div>
    <EffectStatus queue={queue}/>
    <label className="deck-search audio-search"><Search size={13}/><input ref={search} type="search" placeholder={uiText("Фильтр")}
      aria-label={uiText("Найти дорожку")} value={query} onChange={e => setQuery(e.target.value)}/></label>
  </>

  return <section className="audio-dock music-library" id="output-audio" aria-label={uiText("Аудиотека")} hidden={!visible}
    data-empty={!assets.length && !rows.length && !loading && !error && !queue.error && !stopMusic}
    data-dragging={dragging} onDragEnter={drag} onDragOver={drag} onDrop={drop}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDragging(false)
    }}>
    {split ? <PaneSplit id="audio-navigation" label={uiText("Высота папок аудио")} className="audio-split"
      defaultSize={163} minFirst={58} minRest={112} fitFirst first={folders} rest={tracks}/> : tracks}
    {actions.menu && <AudioMenu actions={actions} canMove={!!group && !actions.protectedMode}
      folders={folderPaths(groups).filter(row => row.group.id !== group?.id)}
      transfer={(action, target) => {
        const row = actions.menu!.row
        actions.close()
        if (row.file) void updateFolders({ action, folder: group?.id, target, entry: row.key, asset: row.file.id })
      }}/>}
    {actions.dialog && <MediaInspector stopMusic={stopMusic} actions={actions} rows={rows} fit="contain" scope={view}/>}
    {dragging && <div className="audio-drop-target">
      <Upload size={22}/>
      <strong>{progress ? uiText("Дождитесь завершения загрузки") : uiText("Отпустите, чтобы добавить в список")}</strong>
      <span>{loading ? uiText("Загрузка аудиотеки…") : group?.name ?? uiText("Все дорожки")}</span>
    </div>}
  </section>
}
