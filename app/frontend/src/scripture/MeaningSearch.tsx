import { closingQuote, uiText } from '../i18n.ts'
import { Eye, Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Verse } from '../protocol'
import { searchMeaning } from '../transport/semantic'
import type { VoiceMatch } from './useVoice'
import './meaning-search.css'

type Props = {
  last: string
  translation: string
  preferred?: string
  onPreview: (verse: Verse, match: VoiceMatch) => void
}

type SearchState = { phrase: string; matches?: VoiceMatch[]; error?: string }

export function MeaningSearch({ last, translation, preferred, onPreview }: Props) {
  const [search, setSearch] = useState<SearchState>()
  const request = useRef<AbortController | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const loading = search && !search.matches && !search.error

  useEffect(() => () => request.current?.abort(), [])

  function close() {
    request.current?.abort()
    request.current = null
    setSearch(undefined)
  }

  async function find() {
    const controller = new AbortController()
    request.current?.abort()
    request.current = controller
    // Распознавание продолжается. Заголовок и результаты относятся к одному снимку фразы.
    const phrase = last
    setSearch({ phrase })
    try {
      const matches = await searchMeaning(phrase, translation, controller.signal)
      if (!controller.signal.aborted) setSearch({ phrase, matches })
    } catch (err) {
      if (!controller.signal.aborted) {
        setSearch({ phrase, error: err instanceof Error ? err.message : uiText("Не удалось выполнить поиск.") })
      }
    }
  }

  function choose(verse: Verse, match: VoiceMatch) {
    onPreview(verse, match)
    close()
    requestAnimationFrame(() => {
      container.current?.closest('#output-voice')?.querySelector<HTMLElement>('.speech-verse')?.focus()
    })
  }

  if (!last && !search) return null
  return <div className="meaning" ref={container}>
    <div className="meaning-query">
      {last && <button type="button" className="meaning-find" disabled={!!loading}
        title={last} onClick={() => void find()}>
        <Search size={15}/> {loading ? uiText("Ищу…") : uiText("Найти по смыслу")}
      </button>}
      <span title={last || search?.phrase}>{last || search?.phrase}</span>
      {search && <button type="button" className="meaning-close" aria-label={uiText("Закрыть поиск по смыслу")}
        onClick={close}><X size={15}/></button>}
    </div>
    {last && search && search.phrase !== last && <p className="meaning-snapshot">{uiText("По запросу «")}{search.phrase}{closingQuote}</p>}
    {loading && <p role="status">{uiText("При первом поиске загружается локальная модель.")}</p>}
    {search?.error && <p role="alert" className="speech-error">{search.error}</p>}
    {search?.matches?.length === 0 && <p role="status">{uiText("Подходящих стихов нет. Проверьте перевод или адрес.")}</p>}
    {search?.matches?.map(match => {
      const verse = match.verses.find(v => v.translation === preferred) ?? match.verses[0]
      if (!verse) return null
      return <button type="button" className="meaning-hit" key={match.reference}
        aria-label={uiText("В предпросмотр · ") + match.reference + ' · ' + verse.translation}
        onClick={() => choose(verse, match)}>
        <strong>{match.reference}</strong>
        <small>{match.evidence === 'exact' ? uiText("Явная ссылка · ") : ''}{verse.translation}</small>
        <Eye size={15}/>
        <span>{verse.text}</span>
      </button>
    })}
  </div>
}
