import { useEffect, useState } from 'react'
import type { ScriptureText, Verse, VerseNeighbors, VerseTemplate } from '../protocol'
import { pages } from '../display/verseLayout'
import { api } from '../transport/http'

// Стихи вокруг показанного. Длинный стих из сетки идёт частями, поэтому сначала листаем их.
export function useVerseNeighbors(current?: ScriptureText | null, template?: VerseTemplate) {
  const [reference, suffix] = current?.reference.split(' · ') ?? []
  const translation = current?.translation ?? suffix
  const text = current?.text
  const [retry, reload] = useState(0)
  const [result, setResult] = useState<{ reference: string; rows?: VerseNeighbors[] }>()
  useEffect(() => {
    if (!reference) return
    const controller = new AbortController()
    const signal = controller.signal
    api<VerseNeighbors[]>('/api/bible/neighbors?reference=' + encodeURIComponent(reference), { signal })
      .then(rows => { if (!signal.aborted) setResult({ reference, rows }) })
      .catch(() => { if (!signal.aborted) setResult({ reference }) })
    return () => controller.abort()
  }, [reference, retry])

  const loaded = !!reference && result?.reference === reference
  const rows = loaded ? result?.rows : undefined
  const same = rows?.filter(row => !translation || row.current.translation === translation) ?? []
  const parts = current?.parallel_text || same.length !== 1 ? [] : pages(same[0].current, template)
  const part = parts.length > 1 ? parts.findIndex(verse => verse.text === text) : -1
  const matches = same.filter(row => row.current.text === text)
  const active = part >= 0 ? same[0] : matches.length === 1 ? matches[0] : undefined

  function neighbor(key: 'previous' | 'next'): Verse | undefined {
    if (part >= 0) {
      const sibling = parts[part + (key === 'next' ? 1 : -1)]
      if (sibling) return sibling
    }
    const verse = active?.[key]
    if (!verse) return
    if (current?.parallel_translation) {
      const pair = rows?.find(row => row.current.translation === current.parallel_translation)?.[key]
      return pair?.reference === verse.reference
        ? { ...verse, parallel_translation: pair.translation, parallel_text: pair.text } : undefined
    }
    if (part < 0) return verse
    return pages(verse, template).at(key === 'next' ? 0 : -1)
  }

  return { reference, translation, text, loaded, rows, active, previous: neighbor('previous'), next: neighbor('next'),
    reload: () => reload(retry + 1) }
}
