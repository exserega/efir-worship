import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { api } from '../transport/http'
import type { Verse } from '../protocol'

export function AssistantLookup({ ready, onShow }: { ready: boolean; onShow: (verse: Verse) => void }) {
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
    setStatus('Ищем…')
    try {
      const matches = await api<Verse[]>('/api/bible/search?q=' + encodeURIComponent(query.trim()), { signal: current.signal })
      if (current.signal.aborted) return
      setResults(matches.slice(0, 5))
      setStatus(matches.length ? '' : 'Стих не найден в локальном переводе.')
    } catch (error) {
      if (!current.signal.aborted) setStatus((error as Error).message)
    }
  }

  return <details className="assistant-lookup">
    <summary><Search size={15} /> Найти стих вручную</summary>
    <form onSubmit={(event) => { event.preventDefault(); void lookup() }}>
      <input aria-label="Библейская ссылка" placeholder="Бытие 1:1" type="search" maxLength={180}
        value={query} onChange={(event) => {
          request.current?.abort(); setQuery(event.currentTarget.value); setResults([]); setStatus('')
        }} />
      <button type="submit" className="button" disabled={!query.trim()}>Найти</button>
    </form>
    {status && <p className="muted" role="status">{status}</p>}
    {results.map((verse) => <button key={verse.reference + verse.translation} type="button" className="assistant-choice"
      aria-label={`Показать ${verse.reference} · ${verse.translation}`} disabled={!ready} onClick={() => onShow(verse)}>
      <strong>{verse.reference}</strong><span>{verse.text}</span><small>{verse.translation}</small>
    </button>)}
  </details>
}
