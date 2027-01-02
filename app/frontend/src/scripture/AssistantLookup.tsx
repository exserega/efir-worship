import { uiText } from '../i18n.ts'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { preferredFirst } from '../bible/preferredFirst'
import { searchBible } from '../transport/bible'
import type { Verse } from '../protocol'

export function AssistantLookup({ ready, preferred, onShow }: { ready: boolean; preferred: string; onShow: (verse: Verse) => void }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Verse[]>([])
  const [status, setStatus] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function lookup() {
    if (!query.trim()) return
    request.current?.abort()
    const current = new AbortController()
    request.current = current
    setResults([])
    setStatus(uiText("Ищем…"))
    try {
      const matches = await searchBible(query.trim(), '', current.signal)
      if (current.signal.aborted) return
      setResults(preferredFirst(matches, preferred).slice(0, 5))
      setStatus(matches.length ? '' : uiText("Стих не найден в локальном переводе."))
    } catch (error) {
      if (!current.signal.aborted) setStatus((error as Error).message)
    }
  }

  return <details className="assistant-lookup">
    <summary><Search size={15} />{uiText(" Найти стих вручную")}</summary>
    <form onSubmit={(event) => { event.preventDefault(); void lookup() }}>
      <input aria-label={uiText("Библейская ссылка")} placeholder={uiText("Бытие 1:1")} type="search" maxLength={180}
        value={query} onChange={(event) => {
          request.current?.abort(); setQuery(event.currentTarget.value); setResults([]); setStatus('')
        }} />
      <button type="submit" className="button" disabled={!query.trim()}>{uiText("Найти")}</button>
    </form>
    {status && <p className="muted" role="status">{status}</p>}
    {results.map((verse) => <button key={verse.reference + verse.translation} type="button" className="assistant-choice"
      aria-label={`${uiText("Показать ")}${verse.reference} · ${verse.translation}`} disabled={!ready} onClick={() => onShow(verse)}>
      <strong>{verse.reference}</strong><span>{verse.text}</span><small>{verse.translation}</small>
    </button>)}
  </details>
}
