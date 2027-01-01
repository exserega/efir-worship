import { uiText, uiLocale } from '../../i18n.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { clearDraft, markOpen, saveDraft, type Draft, type SongInput } from './draftStore'
import type { useEditorHistory } from './useEditorHistory'

export function useDraftBackup(presentation: string | undefined, history: ReturnType<typeof useEditorHistory>,
  recoveredId?: string, input?: SongInput) {
  const [id] = useState(() => recoveredId ?? crypto.randomUUID())
  const [song, setSong] = useState(input)
  const [failure, setFailure] = useState('')
  const [written, setWritten] = useState('')
  const revision = useRef(0)
  const pending = useRef<Draft | undefined>(undefined)
  const writing = useRef(false)
  const exists = useRef(!!recoveredId)
  const { saved, slides, selected, dirty } = history
  useLayoutEffect(() => markOpen(id), [id])

  function discard() {
    if (!exists.current) return
    pending.current = undefined
    exists.current = false
    const turn = ++revision.current
    setWritten('')
    void clearDraft(id).then(() => {
      if (revision.current === turn) setFailure('')
    }, () => {
      if (revision.current !== turn) return
      exists.current = true
      setFailure(uiText("Не удалось удалить локальный черновик. Он может появиться при следующем открытии."))
    })
  }

  // Пока диск занят, держим только последнее положение рамок и последний текст.
  async function flush() {
    if (writing.current) return
    writing.current = true
    while (pending.current) {
      const row = pending.current
      pending.current = undefined
      const turn = revision.current
      try {
        await saveDraft(row)
        if (revision.current === turn) {
          setFailure('')
          setWritten(new Date(row.updated).toLocaleTimeString(uiLocale))
        }
      } catch {
        if (revision.current === turn) {
          setWritten('')
          setFailure(uiText("Не удалось записать черновик на этом ПК. Сохраните правки в библиотеку перед выходом."))
        }
      }
    }
    writing.current = false
  }

  useLayoutEffect(() => {
    if (!presentation) return
    if (!dirty && !song) {
      discard()
      return
    }
    ++revision.current
    exists.current = true
    pending.current = { id, presentation, updated:Date.now(), before:saved, slides, active:selected.id, song }
    void flush()
  }, [presentation, saved, slides, selected.id, dirty, song, id])

  return { discard, written, failure, setSong }
}
