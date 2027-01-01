import { uiText } from '../i18n.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { protectionHint, useProtected } from '../presentation/serviceGuard'
import { recentEffect, type Effect } from './transitionHistory'
import { api, json } from '../transport/http'
import { sortMedia } from './sortMedia'
import { originalFile, uploadMedia } from '../transport/mediaOrigins'
import { defaults, durationOf, mode, type Options, type Panel, type Row, type Settings, type Target } from './options'

type Source = { view: string; key: string; asset_id: string }
type Edit = { kind: string } & Record<string, unknown>
type Clipboard = Source & { cut: boolean; name: string }
type Replacement = { file: File; id?: string }
type Origin = MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>

export function useMediaActions(view: string, reload: () => Promise<void>, select: (key: string) => void,
  report: (error: string) => void, busy: boolean, visible: boolean) {
  const protectedMode = useProtected()
  const [menu, setMenu] = useState<Target>()
  const [dialog, setDialog] = useState<{ target: Target; panel: Panel; patch?: Partial<Options> }>()
  const [clipboard, setClipboard] = useState<Clipboard>()
  const [links, setLinks] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState('')
  const request = useRef<{ key: string; id: string } | null>(null)
  const locked = useRef(false)
  // Во время записи плитки отключены. Возвращаем фокус после обновления DOM.
  const focusAfterSave = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    if (saving || dialog || !focusAfterSave.current) return
    const focus = focusAfterSave.current
    focusAfterSave.current = null
    focus()
  }, [saving, dialog])

  const audio = view === 'audio' || view.startsWith('audio/')
  const loadLinks = () => api<Record<string, string>>('/api/media/follows?view=' + encodeURIComponent(view))
  useEffect(() => {
    if (!visible || audio || view === 'initial') return
    let live = true
    setLinks({})
    void loadLinks().then(value => { if (live) setLinks(value) })
      .catch(error => { if (live) report(error.message) })
    return () => { live = false }
  }, [view, visible])

  function close() {
    const origin = (menu ?? dialog?.target)?.origin
    setMenu(undefined)
    setDialog(undefined)
    setFailure('')
    if (origin) requestAnimationFrame(() => {
      if (document.activeElement === document.body || document.activeElement?.closest('.media-menu-shield')) {
        origin.focus({ preventScroll: true })
      }
    })
  }

  function inspect(target: Target, panel: Panel, patch?: Partial<Options>) {
    setMenu(undefined)
    setFailure('')
    setDialog({ target, panel, patch })
  }

  function initial(row: Row): Settings {
    const file = row.file!
    return { name: file.name, options: file.options ?? defaults, follow: links[row.key] || '' }
  }

  function source(row: Row): Source {
    return { view, key: row.key, asset_id: row.file!.id }
  }

  async function write(row: Row, edit: Edit, origin = source(row), replacement?: Replacement) {
    if (protectedMode && edit.kind === 'delete') { setFailure(protectionHint); return }
    if (busy && dialog) setFailure(uiText("Нет связи или выполняется другая команда. Повторите сохранение."))
    if (locked.current || busy) return
    locked.current = true
    setSaving(true)
    setFailure('')
    report('')
    try {
      if (edit.kind === 'save' && row.file?.kind === 'video') {
        const options = edit.options as Options
        if (!options.duration) options.duration = await durationOf(row.file)
      }
      if (replacement) {
        if (!replacement.id) {
          const params = new URLSearchParams({ filename: replacement.file.name, replacement: origin.asset_id })
          if (audio) params.set('scope', 'audio')
          const uploaded = await uploadMedia(params, replacement.file)
          replacement.id = uploaded.id
        }
        edit.replacement = replacement.id
      }
      if (edit.order === 'custom') {
        edit.sequence = await sortMedia(edit.rows as Row[], String(edit.field))
        delete edit.rows
        delete edit.field
      }
      const body = { ...origin, ...edit }
      const key = JSON.stringify(body)
      if (request.current?.key !== key) request.current = { key, id: crypto.randomUUID() }
      const result = await api<string>('/api/media/change', json({ ...body, id: request.current.id }))
      if (dialog && edit.kind === 'save') {
        const id = (edit.options as Options).transition
        if (dialog.panel === 'Переходы' || id !== initial(row).options.transition) recentEffect(id as Effect)
      }
      await reload()
      if (!audio) setLinks(await loadLinks())
      request.current = null
      if (edit.kind === 'move') setClipboard(undefined)
      if (edit.kind === 'delete' && clipboard?.asset_id === row.file?.id) setClipboard(undefined)
      select(result)
      close()
      focusAfterSave.current = () => {
        if (audio) {
          if (!dialog || !visible) return
          const dock = document.querySelector('#output-audio:not([hidden])')
          if (dock && document.activeElement === document.body) {
            dock.querySelector<HTMLElement>('.audio-tracks button:enabled, input[type=search]')?.focus()
          }
          return
        }
        if (dialog && edit.kind === 'save' && dialog.target.origin.isConnected) {
          dialog.target.origin.focus({ preventScroll: true })
          return
        }
        const tile = document.querySelector<HTMLElement>('[data-media-key="' + CSS.escape(result) + '"]')
        if (tile) tile.focus({ preventScroll: edit.kind !== 'duplicate' })
        else document.querySelector<HTMLElement>('.media-strip')?.focus()
      }
    } catch (err) {
      const message = (err as Error).message
      const text = err instanceof TypeError ? uiText("Нет ответа. Проверьте связь и повторите действие.") : message
      if (dialog) setFailure(text)
      else report(text)
    } finally {
      locked.current = false
      setSaving(false)
    }
  }

  async function save(row: Row, settings: Settings, replacement?: Replacement) {
    const asset = row.file!
    await write(row, { kind: 'save', ...settings, options: { ...settings.options }, previous: asset.options,
      previous_name: asset.name, previous_source: asset.source_id, previous_follow: links[row.key] || '' }, source(row), replacement)
  }

  function quick(target: Target, patch: Partial<Options>, next?: string) {
    const data = initial(target.row)
    const options = { ...data.options, ...patch }
    let follow = next ?? data.follow
    if (target.row.file?.kind === 'video') {
      if (next && mode(options) === 'loop') options.playback = 'once'
      if (mode(options) === 'loop') follow = ''
    } else if (next && !options.duration) options.duration = 5
    close()
    void save(target.row, { ...data, options, follow })
  }

  function sort(target:Target, rows:Row[], field:string) {
    close()
    if (['path','layer','format','duration','original'].includes(field)) {
      void write(target.row, {kind:'sort', order:'custom', rows, field})
    } else void write(target.row, {kind:'sort', order:field})
  }

  function act(target: Target, action: string) {
    const row = target.row
    close()
    if (protectedMode && action === 'Удалить') { report(protectionHint); return }
    if (action === 'copy' || action === 'cut') {
      setClipboard({ ...source(row), name: row.name, cut: action === 'cut' })
    } else if (action === 'paste' && clipboard) {
      const { name, cut, ...from } = clipboard
      void write(row, { kind: cut ? 'move' : 'duplicate', destination: view, anchor: row.key }, from)
    } else if (action === 'duplicate') void write(row, { kind: action, anchor: row.key })
    else if (action === 'reveal') {
      void originalFile(row.file!.source_id ?? row.file!.id, 'show').then(result => {
        if (result.error) report(result.error)
        else if (!result.available) inspect(target, 'Свойства')
      })
    } else inspect(target, action as Panel)
  }

  function target(e: Origin, row: Row) {
    const origin = e.currentTarget
    const rect = origin.getBoundingClientRect()
    return { row, origin, x: 'clientX' in e && e.clientX ? e.clientX : rect.left + 12,
      y: 'clientY' in e && e.clientY ? e.clientY : rect.top + 18 }
  }

  function shortcutFor(e: KeyboardEvent<HTMLElement>) {
    if (audio && (e.ctrlKey || e.metaKey)) return ''
    return (e.ctrlKey || e.metaKey) ? ({ KeyX: 'cut', KeyC: 'copy', KeyV: 'paste',
      KeyD: 'duplicate' } as Record<string, string>)[e.code] :
      e.key === 'Delete' ? 'Удалить' : e.key === 'F2' ? 'Переименовать' :
      e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10') ? 'menu' : ''
  }

  function handlers(row: Row) {
    return {
      'data-media-key': audio ? undefined : row.key,
      'data-cut': clipboard?.cut && clipboard.view === view && clipboard.key === row.key,
      'aria-haspopup': 'menu' as const,
      onContextMenu(e: MouseEvent<HTMLElement>) {
        e.preventDefault()
        if (busy || saving) return
        select(row.key)
        setMenu(target(e, row))
      },
      onKeyDown(e: KeyboardEvent<HTMLElement>) {
        const shortcut = shortcutFor(e)
        if (!shortcut) return
        e.preventDefault()
        e.stopPropagation()
        if (e.repeat || busy || saving || (shortcut === 'paste' && !clipboard)) return
        select(row.key)
        const item = target(e, row)
        if (shortcut === 'menu') setMenu(item)
        else act(item, shortcut)
      },
    }
  }

  function paste() {
    if (!clipboard) return
    const { name, cut, ...from } = clipboard
    void write({ key: '', name }, { kind: cut ? 'move' : 'duplicate', destination: view }, from)
  }

  return { protectedMode, sort, links, shortcut: shortcutFor, actDelete: (row: Row) => write(row, { kind: 'delete' }), menu, dialog, initial, close, inspect, act, save, saving, failure, quick, handlers, clipboard,
    paste, cancelCut: () => setClipboard(undefined) }
}
