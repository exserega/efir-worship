import { uiText } from '../../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { readSongs } from '../../transport/songCare'
import type { LibraryCommand } from '../libraryProtocol'
import { batch, groups, type Kind, type Review } from './songCare'
import { scan } from './scan'

export function useSongCare(command: LibraryCommand, enabled: boolean, close: () => void) {
  const [rows, setRows] = useState<Review[]>([])
  const [library, setLibrary] = useState('')
  const [progress, setProgress] = useState(uiText("Загрузка песен…"))
  const [saving, setSaving] = useState(false)
  const [checking, setChecking] = useState(true)
  const [notice, setNotice] = useState('')
  const [failure, setFailure] = useState<'load' | 'command' | 'check'>()
  const [queue, setQueue] = useState<Review[]>()
  const [saved, setSaved] = useState(0)
  const controller = useRef<AbortController>(null)

  useEffect(() => {
    const request = new AbortController()
    controller.current = request
    const { signal } = request
    async function load() {
      const archive = await readSongs(signal)
      signal.throwIfAborted()
      setLibrary(archive.library_id)
      const songs = archive.songs.flatMap(groups)
      setProgress(uiText("Проверено 0 из ") + songs.length)
      await scan(songs, signal, undefined, (done, reviews) => {
        setRows(reviews)
        setProgress(uiText("Проверено ") + done + uiText(" из ") + songs.length)
      })
    }
    load().catch(() => {
      if (!signal.aborted) { setFailure('load'); setProgress('') }
    }).finally(() => {
      if (!signal.aborted) setChecking(false)
    })
    return () => request.abort()
  }, [])

  async function toggle(row: Review, kind: Kind) {
    const selected = new Set(row.findings.filter(f => f.checked).map(f => f.kind))
    if (selected.has(kind)) selected.delete(kind)
    else selected.add(kind)
    setChecking(true)
    setFailure(undefined)
    setNotice('')
    try {
      const [next] = await scan([row], controller.current!.signal, selected)
      setRows(all => all.map(item => item === row ? next : item))
    } catch { setFailure('check') }
    finally { setChecking(false) }
  }

  // Следующий пакет отправляем после рендера с новой ревизией пульта.
  useEffect(() => {
    if (!queue) return
    const signal = controller.current!.signal
    async function submit(pending: Review[]) {
      const songs = batch(pending)
      if (!enabled || !await command({ kind:'clean_songs', library_id:library, songs })) {
        setFailure('command')
        setQueue(undefined)
        return
      }
      const changed = new Map(songs.map(edit => [edit.presentation_id, edit.slides]))
      const keys = new Set(pending.filter(row => changed.has(row.deck.id)).map(row => row.key))
      const count = saved + keys.size
      setSaved(count)
      setNotice(uiText("Исправлено песен: ") + count + uiText(". Прежний вид — в истории версий песни"))
      // В сборнике могут остаться неотмеченные песни. Для них тоже обновляем before.
      const latest = rows.map(row => {
        const slides = changed.get(row.deck.id)
        return slides ? { ...row, deck: { ...row.deck, slides } } : row
      })
      const unresolved = await scan(latest.filter(row => keys.has(row.key)), signal, new Set())
      const byKey = new Map(unresolved.map(row => [row.key, row]))
      const remaining = latest.flatMap(row => keys.has(row.key) ? byKey.get(row.key) ?? [] : row)
      setRows(remaining)
      const next = remaining.filter(row => row.changes.size)
      setQueue(next.length ? next : undefined)
    }
    submit(queue).catch(() => {
      if (!signal.aborted) { setFailure('check'); setQueue(undefined) }
    })
  }, [queue])

  async function open(id: string) {
    setSaving(true)
    setFailure(undefined)
    try {
      if (await command({ kind:'open_presentation', presentation_id:id })) close()
      else setFailure('command')
    } catch { setFailure('command') }
    finally { setSaving(false) }
  }

  const marked = rows.filter(row => row.changes.size)
  function save() {
    setFailure(undefined)
    setNotice('')
    setSaved(0)
    setQueue(marked)
  }
  return { rows, progress, saving:saving || !!queue, checking, notice, failure,
    count:marked.length, save, toggle, open }
}
