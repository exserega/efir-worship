import { useFeatures } from '../transport/features'
import { uiText } from '../i18n.ts'
import { useDropdown } from './useDropdown'
import { ContentsLink, useManualFields } from './BibleSession'
import { preferredFirst } from './preferredFirst'
import { preferredEdition, remember } from './edition'
import { matchesWord } from '../matchesWord'
import { Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { cleanText } from '../presentation/editor/cleanText'
import type { Verse } from '../protocol'
import { PassageStart, isPassage } from '../scripture/PassageStart'
import { references, searchBible, translations } from '../transport/bible'
import { looksLikeList, VerseList, type Preview, type VersePlan } from './VerseList'
import { searchMeaning } from '../transport/semantic'
import './verse-search.css'

type Props = {
  searchRequest?: {query?:string}
  central?: boolean
  plan?: VersePlan
  focus: boolean
  compact: boolean
  onSelect: (verse: Verse) => void
  onSearching?: (active: boolean) => void
  // Второй Enter с тем же запросом. Нет обработчика — выбранный стих уже на экране.
  onConfirm?: () => void
}

const normalize = (value: string) => value.toLowerCase().replaceAll('ё', 'е')
const terms = (value: string) => normalize(value).match(/\p{L}+|\d+/gu) ?? []

function highlight(text: string, words: string[]) {
  return text.split(/(\p{L}+|\d+)/gu).map((part, index) => {
    if (!(index % 2)) return part
    const token = normalize(part)
    return words.some(word => matchesWord(token, word)) ? <mark key={index}>{part}</mark> : part
  })
}

export function VerseSearch({ searchRequest, central, plan, focus, compact, onSelect, onSearching, onConfirm }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const pasted = useRef<{summary:string; text:string} | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const [preview, setPreview] = useState<Preview>()
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const request = useRef<AbortController | null>(null)
  const [versions, setVersions] = useState<string[]>([])
  const {translation, setTranslation, query, setQuery} = useManualFields()
  const [opened, setOpened] = useState(false)
  const {root,panel} = useDropdown(!!central && opened,close,!!preview)
  const [results, setResults] = useState<Verse[]>([])
  const [active, setActive] = useState(0)
  const [message, setMessage] = useState('')
  const [semantic, setSemantic] = useState(false)
  const [loading, setLoading] = useState(false)
  // Запрос, по которому стих уже выбран с клавиатуры, и повторный Enter до ответа поиска.
  const [chosen, setChosen] = useState('')
  const preparing = useRef('')
  const again = useRef(false)
  const search = JSON.stringify([query.trim(), translation])
  const words = terms(query)
  const canSuggest = useFeatures()?.meaning !== false && words.length > 1 && !/\d/.test(query)

  useEffect(() => { if (focus) input.current?.focus() }, [focus])
  useEffect(() => { onSearching?.(opened) }, [opened, onSearching])
  useEffect(() => {
    const controller = new AbortController()
    translations(controller.signal).then(names => {
      if (controller.signal.aborted) return
      setVersions(names)
      const saved = remember()
      if (saved && !names.includes(saved)) {
        remember('')
        setTranslation('')
        if (opened && input.current) find(input.current.value, '', 'submit')
      }
    }).catch(() => { /* Ручной поиск доступен и без списка переводов. */ })
    return () => controller.abort()
  }, [opened])
  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => {
    if (opened && !input.current?.closest('.manual-search')?.contains(document.activeElement)) close()
  }, [query, translation])

  useEffect(() => {
    if (!searchRequest?.query) return
    pasted.current = null
    setChosen('')
    setQuery(searchRequest.query)
    input.current?.focus()
    find(searchRequest.query, translation, 'submit')
  }, [searchRequest])

  function clear() {
    request.current?.abort()
    preparing.current = ''
    again.current = false
    setPreview(undefined)
    setResults([])
    setActive(0)
    setMessage('')
    setLoading(false)
    setSemantic(false)
  }

  function close() {
    clear()
    setOpened(false)
  }

  function choose(verse: Verse) {
    const show = again.current
    onSelect(verse)
    setChosen('')
    if (compact || central) close()
    return show
  }

  function chooseByKey(verse: Verse) {
    const show = choose(verse)
    if (!compact && !central) return
    setChosen(search)
    // Выбор стиха применится в следующем кадре, показ идёт после него.
    if (show) confirming(true)
  }
  const [confirmed, confirming] = useState(false)
  useEffect(() => {
    if (!confirmed) return
    confirming(false)
    onConfirm?.()
  }, [confirmed])

  function finish() {
    close()
    pasted.current = null
    setQuery('')
    input.current?.blur()
  }

  function find(value: string, version: string, mode: 'live' | 'submit' | 'prepare' | 'meaning') {
    clear()
    const text = value.trim()
    const source = pasted.current?.summary === value ? pasted.current.text : text
    const valid = terms(source).length > 0
    setOpened(valid)
    if (!valid) return
    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    const meaning = mode === 'meaning'
    setSemantic(meaning)
    setLoading(true)
    if (mode === 'prepare') preparing.current = search
    async function load() {
      try {
        const primary = preferredEdition(version || plan?.translation, versions.length ? versions : undefined)
        if (central && plan && primary && !meaning && looksLikeList(source)) {
          if (source.length > 6000) throw Error(uiText("Разделите список на части до 6000 знаков."))
          const parallel = plan.parallel && plan.parallel !== primary ? plan.parallel : undefined
          const {items} = await references(source, primary, parallel, signal)
          if (signal.aborted) return
          if (items.length >= 2) {
            if (pasted.current && source.length > 70) {
              const summary = uiText("Места из сообщения")
              pasted.current = {summary,text:source}
              setQuery(summary)
            }
            setPreview({items,translation:primary,parallel,plan_id:plan.id,signal})
            return
          }
        }
        const matches = meaning
          ? (await searchMeaning(text, version, signal)).flatMap(match => match.verses)
          : await searchBible(text, version, signal)
        if (signal.aborted) return
        const rows = preferredFirst(matches, primary)
        setResults(rows)
        if (!rows.length) setMessage(isPassage({ reference: text })
          ? uiText("Отрывок доступен, если в переводе есть все его стихи.") : uiText("Совпадений нет. Проверьте слова или перевод."))
        if (mode === 'prepare' && rows.length && document.activeElement === input.current) chooseByKey(rows[0])
      } catch (error) {
        if (!signal.aborted) setMessage(error instanceof TypeError ? uiText("Нет связи с сервером. Повторите поиск.") : (error as Error).message)
      } finally {
        if (!signal.aborted) {
          setLoading(false)
          preparing.current = ''
        }
      }
    }
    const timer = window.setTimeout(load, mode === 'live' ? 150 : 0)
    signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true })
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter') {
      event.preventDefault()
      if (event.repeat) return
      if (preview) addButton.current?.click()
      else if (results[active]) chooseByKey(results[active])
      else if (chosen === search) onConfirm?.()
      else if (preparing.current === search) again.current = true
      else if (!semantic) find(query, translation, 'prepare')
    } else if (results.length && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault()
      const index = Math.max(0, Math.min(results.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)))
      setActive(index)
      list.current?.children[index]?.scrollIntoView({ block: 'nearest' })
    }
  }

  return <div ref={root} className="manual-search" onKeyDown={event => {
    if (event.key !== 'Escape' || !opened) return
    event.preventDefault()
    event.stopPropagation()
    close()
    input.current?.focus()
  }}>
    <form className="search-form" onSubmit={event => {
      event.preventDefault()
      find(query, translation, 'submit')
    }}>
      <input ref={input} aria-label={compact ? uiText("Место Писания или фраза") : uiText("Ссылка или фраза")}
        placeholder={uiText("Ин 3:16 или слова из стиха")} maxLength={180} autoComplete="off"
        aria-controls={opened ? id : undefined} aria-activedescendant={results[active] ? id + active : undefined}
        onPaste={event => {
          if (!central || !plan) return
          const text = cleanText(event.clipboardData.getData('text/plain')).trim()
          if (!looksLikeList(text)) return
          event.preventDefault()
          const line = text.replace(/[\r\n]+/g, '; ')
          const summary = line.length > 180 ? line.slice(0, 177) + '…' : line
          pasted.current = {summary,text}
          setQuery(summary)
          find(summary, translation, 'submit')
        }}
        value={query} onClick={() => { if (!opened && query) find(query,translation,'live') }} onKeyDown={keys} onChange={event => {
          pasted.current = null
          setQuery(event.target.value)
          find(event.target.value, translation, 'live')
        }}/>
      {!opened && chosen === search && onConfirm && <span className="search-again" role="status">{uiText("Enter — показать")}</span>}
      {opened && <button type="button" className="icon-button" aria-label={uiText("Закрыть результаты")} onClick={close}><X size={16}/></button>}
      {compact && <ContentsLink/>}
      <button type="submit" className="icon-button" aria-label={compact ? uiText("Поиск места Писания") : uiText("Найти стих")}><Search size={17}/></button>
    </form>
    {opened && <div ref={panel} className={central ? "bw-results" : undefined} popover={central ? "manual" : undefined}>
      <div className="manual-filter">
        <select aria-label={uiText("Перевод для ручного поиска")} title={preview?.translation || translation || uiText("Все переводы")}
          value={preview?.translation || translation} onChange={event => {
          const name = event.target.value
          remember(name)
          setTranslation(name)
          find(query, name, 'submit')
          input.current?.focus()
        }}>
          {!preview && <option value="">{uiText("Все переводы")}</option>}
          {versions.map(name => <option key={name}>{name}</option>)}
        </select>
        {canSuggest && !preview && <button type="button" className="button" aria-label={uiText("Поиск по смыслу вручную")}
          aria-pressed={semantic} onClick={() => {
            find(query, translation, semantic ? 'submit' : 'meaning')
            input.current?.focus()
          }}>{semantic ? uiText("По словам") : uiText("По смыслу")}</button>}
      </div>
      {(semantic || message || loading) && <p role="status" className="muted">
        {message || (loading ? (semantic ? uiText("Ищу по смыслу на этом компьютере…") : uiText("Ищу…")) : uiText("Подсказки по смыслу"))}
      </p>}
      {preview && plan ? <div id={id}>
        <VerseList {...{preview,plan,addButton,choose,finish}} focus={() => input.current?.focus()}/>
      </div> : <div id={id} ref={list} className="manual-results">
        {results.map((verse, index) => <div key={verse.translation + verse.reference}>
          <button type="button" className="verse-result" id={id + index} data-active={active === index}
            data-range={isPassage(verse)} onClick={() => choose(verse)}>
            <strong>{verse.reference}{isPassage(verse) && uiText(" · Весь отрывок")}</strong>
            <small>{verse.translation}</small>
            <span>{highlight(verse.text, words)}</span>
          </button>
          {!compact && isPassage(verse) && <PassageStart verse={verse} onSelect={choose}/>}
        </div>)}
      </div>}
    </div>}
  </div>
}
