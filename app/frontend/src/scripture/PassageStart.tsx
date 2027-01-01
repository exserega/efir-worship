import { uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import { ListOrdered } from 'lucide-react'
import type { Verse, VerseNeighbors } from '../protocol'
import { api } from '../transport/http'

export function isPassage(verse: Pick<Verse, 'reference'>) {
  return /\d+:\d+\s*[-–—]\s*\d+$/.test(verse.reference)
}

export function PassageStart({ verse, onSelect }: { verse: Verse; onSelect: (verse: Verse) => void }) {
  const [first, setFirst] = useState<Verse>()
  const { reference, translation, text } = verse
  useEffect(() => {
    setFirst(undefined)
    const controller = new AbortController()
    api<VerseNeighbors[]>('/api/bible/neighbors?reference=' + encodeURIComponent(reference), {signal:controller.signal})
      .then(rows => {
        const row = rows.find(item => item.current.translation === translation && item.current.text === text)
        if (!controller.signal.aborted) setFirst(row?.first)
      })
      .catch(() => { /* Оставляем доступным исходный отрывок. */ })
    return () => controller.abort()
  }, [reference, translation, text])
  if (!first) return null
  return <button type="button" className="button passage-start" onClick={() => onSelect(first)}
    title={uiText("Подготовить первый стих. После показа можно листать по одному.")}>
    <ListOrdered size={16}/>{uiText(" По стихам · с ")}{first.reference}
  </button>
}
