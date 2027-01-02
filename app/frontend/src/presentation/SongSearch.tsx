import { numberSign, uiText } from '../i18n.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { prepareSong, type SongDesk } from './songDesk'
import { searchSongs, type SongHit, type SongResults } from '../transport/songs'
import '../styles/song-search.css'

import type { SongGuide } from './useSongGuide'
import type { SongFollow } from './useSongFollow'
import { SongControls } from './SongControls'

import { expandWord, lyricWord } from './englishLyrics'
import { normalizer, songWords } from './pageSongIndex'

function excerpt(text: string, query: string) {
  const normalize = normalizer(text)
  const words = new Set(songWords(query).slice(-16))
  const parts = text.split(new RegExp('(' + lyricWord.source + ')', 'u'))
  const matches = (part: string) => expandWord(part).every(word => words.has(normalize(word)))
  const first = parts.findIndex(matches)
  const start = text.length <= 42 ? 0 : Math.max(0, first - 4)
  return <>{start > 0 && '…'}{parts.slice(start).map((part, i) =>
    matches(part) ? <mark key={i}>{part}</mark> : part)}</>
}

function liveRows(matches: SongHit[], showNext: boolean) {
  const groups = new Map<string, SongHit[]>()
  const words = (text?: string) => text?.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')
  for (const hit of matches) {
    const key = JSON.stringify([words(hit.excerpt), hit.section, hit.additional,
      words(hit.next_slide?.excerpt), hit.next_slide?.section])
    const group = groups.get(key)
    if (group) group.push(hit)
    else groups.set(key, [hit])
  }
  return [...groups.values()].flatMap(positions => {
    const rows = [{ next:false, positions }]
    const following = positions.flatMap(hit => hit.next_slide
      ? [{ ...hit, ...hit.next_slide, next_slide:null, following:null }] : [])
    if (showNext && following.length) rows.push({ next:true, positions:following })
    return rows
  })
}

export function SongSearch(props: SongDesk & { guide: SongGuide; follow: SongFollow }) {
  const { state, anchor, enabled, connected, close, guide, follow } = props
  const input = useRef<HTMLInputElement>(null)
  const [text, setText] = useState('')
  const [active, select] = useState(0)
  const [answer, receive] = useState<{key: string; data?: SongResults}>()
  const [chosen, choose] = useState<{ slide: string; revision: number; time?: number }>()
  const query = text.trim()
  const key = JSON.stringify([query, state.epoch, state.revision, anchor])
  const current = connected && answer?.key === key ? answer : undefined
  const live = !query && connected ? guide.live : undefined
  const result = live?.data ?? current?.data
  const library = state.library
  const song = live?.song
  const other = song && song.presentation_id !== library?.presentation_id
  const count = song && live ? live.data.tied : 0
  const sharedPair = live?.local && song?.word_count === 2 && count > 1
  const rows = liveRows(result?.hits.slice(0, count) ?? [], !sharedPair)
  // Когда несколько версий подходят одинаково хорошо, не подмешиваем
  // другие окончания припева. Ручной поиск по-прежнему показывает всю выдачу.
  const versions = live && !song && live.data.tied > 1 && live.data.hits[0]?.exact_words >= 4
  const rest = versions ? live.data.hits.slice(0, live.data.tied) : result?.hits.slice(count) ?? []
  const targets = [...rows.flatMap(row => row.positions), ...rest]
  const start = targets.length - rest.length
  const places = live && JSON.stringify([song?.presentation_id,
    targets.slice(0, start || 1).map(hit => hit.slide_id)])
  const selected = active < targets.length ? active : 0
  const blocked = (hit: SongHit) => !!state.advance_ms && hit.presentation_id !== library?.presentation_id

  // При паузе сохраняем выбор стрелками. Новая строка начинает список заново.
  useLayoutEffect(() => {
    if (!places) return
    select(0)
    document.querySelector('.song-matches')?.scrollTo(0, 0)
  }, [places])

  useEffect(() => {
    setText('')
    select(0)
    input.current?.focus()
    input.current?.scrollIntoView({ block: 'nearest' })
    document.querySelector('.song-matches')?.scrollTo(0, 0)
  }, [props.reveal])

  useEffect(() => {
    if (!query || !connected) {
      receive(undefined)
      return
    }
    select(0)
    receive(undefined)
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const data = await searchSongs(query, anchor, controller.signal)
        if (!controller.signal.aborted) receive({ key, data })
      } catch {
        if (!controller.signal.aborted) receive({ key })
      }
    }, 130)
    return () => { clearTimeout(timer); controller.abort() }
  }, [key, query, anchor, connected])

  function open(hit: SongHit) {
    prepareSong(props, hit, next => {
      choose({ slide:hit.slide_id, revision:next.revision, time:live?.time })
      input.current?.focus({ preventScroll: true })
    })
  }

  const prepared = chosen?.revision === state.revision && anchor === chosen.slide && chosen.time === live?.time
    ? targets.find(hit => hit.slide_id === anchor && hit.presentation_id === library?.presentation_id)
    : undefined
  const info = !connected ? uiText("Нет связи с пультом")
    : prepared ? uiText('Подготовлен слайд ') + numberSign + prepared.number
    : live?.held ? other ? uiText("Последнее совпадение · Другая песня") : uiText("Последнее совпадение")
    : other ? uiText("Возможно, другая песня") + (count > 1 ? uiText(" · Выберите слайд") : '')
    : live?.reason === 'ambiguous' ? uiText("Похожие строки · Выберите слайд")
    : live?.reason === 'context' ? uiText("Продолжение строки")
    : live?.approximate ? uiText("Похожая фраза")
    : sharedPair ? uiText("Совпали два слова · Вариантов — ") + count
    : song ? count > 1 ? uiText("Повтор · Выберите слайд") : uiText("Песня найдена")
    : versions ? uiText("Несколько совпадений · Выберите слайд")
    : live ? live.data.tied > 1 ? uiText("Несколько песен · Уточняем") : uiText("Возможное совпадение")
    : !query ? guide.mode === 'scripture' ? uiText("Для песен выберите «Авто» или «Песни».")
      : guide.voice.phase === 'listening' ? uiText("Ждём слова песни…") : uiText("Введите слова из песни в том порядке, как их поют.")
    : !current ? uiText("Ищем в библиотеке…") : !result ? uiText("Поиск недоступен. Измените запрос или откройте песню вручную.")
    : !result.total ? uiText("Совпадений нет. Попробуйте другую строку или меньше слов.")
    : result.total > result.hits.length ? uiText("Первые ") + result.hits.length + uiText(" из ") + result.total + uiText(" · Уточните фразу")
    : result.tied > 1 ? uiText("Равных совпадений — ") + result.tied : uiText("Найдено слайдов — ") + result.total

  return <section id="output-songs" className="song-search" aria-label={uiText("Тексты песен")} onKeyDown={event => {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
    event.preventDefault()
    close()
    document.querySelector<HTMLElement>('[aria-controls="output-songs"]')?.focus()
  }}>
    <SongControls guide={guide} follow={follow}/>
    <div className="song-field">
      <Search size={16} aria-hidden="true"/>
      <input ref={input} aria-label={uiText("Слова песни")} placeholder={uiText("Слова песни")} value={text} maxLength={400}
        aria-describedby={targets[selected] ? 'song-match-' + selected : undefined}
        autoComplete="off" spellCheck={false}
        onChange={e => { setText(e.target.value); select(0); choose(undefined) }}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          if (!targets.length) return
          if (event.key === 'Enter') {
            event.preventDefault()
            if (!event.repeat) open(targets[selected])
          }
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault()
            const next = Math.max(0, Math.min(targets.length-1, selected + (event.key === 'ArrowDown' ? 1 : -1)))
            select(next)
            document.getElementById('song-match-' + next)?.scrollIntoView({ block:'nearest' })
          }
        }}/>
      {text && <button type="button" title={uiText("Очистить")} aria-label={uiText("Очистить слова песни")}
        onClick={() => { setText(''); select(0); choose(undefined); input.current?.focus() }}><X size={16}/></button>}
    </div>
    <div className="song-info" data-live={!!song && !live?.held && !live?.approximate} data-other={!!other} role="status">{info}</div>
    {!!result?.hits.length && <>
      <div className="song-matches">
        {song && <div className="song-guide-result">
          <div className="song-heading">
            <strong title={song.title}>{song.title}</strong>
            <span>{live?.reason === 'context' ? uiText("По контексту")
              : live?.reason === 'singing' ? uiText("Неточное совпадение")
              : live?.reason === 'ambiguous' ? uiText("Вариантов — ") + count
              : live?.approximate ? uiText("Одно слово неточно") : uiText("Совпало ") + song.exact_words + '/' + song.word_count}</span>
          </div>
          {rows.map((row, index) => {
            const first = row.positions[0]
            const label = row.next ? uiText("Далее") : count > 1 ? uiText("Вариант")
              : live?.approximate ? uiText("Возможно") : live?.held ? uiText("Было") : uiText("Сейчас")
            const copy = <span className="song-line">
              <span><b>{label}</b> {first.section}</span>
              <span className="song-words">{!row.next && live?.local
                ? excerpt(first.excerpt, songWords(live.heard).slice(-first.word_count).join(' ')) : first.excerpt}</span>
            </span>
            const single = row.positions.length === 1
            return <div className="song-row" data-next={row.next} key={index}>
              {!single && copy}
              <div className="song-actions">
                {row.positions.map(hit => {
                  const i = targets.indexOf(hit)
                  return <button type="button" key={hit.slide_id} data-active={i === selected}
                    id={'song-match-' + i} onFocus={() => select(i)} disabled={!enabled || blocked(hit)}
                    aria-label={label + uiText(' · Подготовить слайд ') + numberSign + hit.number + ' · ' + hit.excerpt}
                    title={uiText('Подготовить слайд ') + numberSign + hit.number + uiText(" без показа\n") + hit.excerpt}
                    onClick={() => open(hit)}>
                    {single && copy}<b>{numberSign}{hit.number}</b>
                  </button>
                })}
              </div>
            </div>
          })}
        </div>}
        {rest.map((hit, offset) => {
          const i = start + offset
          const inPlan = library?.items.some(item => item.presentation_id === hit.presentation_id)
          const scope = hit.presentation_id === library?.presentation_id ? uiText("Открыта") : inPlan ? uiText("В плане") : uiText("Вне плана")
          return <button type="button" key={hit.presentation_id + '/' + hit.slide_id}
            id={'song-match-' + i} data-active={i === selected} onFocus={() => select(i)}
            aria-label={uiText("Подготовить ") + hit.title + uiText(", слайд ") + hit.number + ', ' + scope}
            title={hit.title + ' · ' + hit.section + '\n' + hit.excerpt}
            disabled={!enabled || blocked(hit)} onClick={() => open(hit)}>
            <span className="song-heading"><strong>{hit.title}</strong><span>{scope}</span></span>
            <span className="song-words">{excerpt(hit.excerpt, live?.heard ?? query)}</span>
            <span className="song-detail"><b>{numberSign}{hit.number}</b><span>{hit.section}</span>
              {hit.additional && <span>{uiText("Доп. текст")}</span>}<span>{uiText("Совпало ")}{hit.exact_words}/{hit.word_count}</span></span>
          </button>
        })}
      </div>
      <div className="song-hint">{result.hits.some(blocked) ? uiText("Для смены песни остановите автопереход.")
        : uiText("↑ ↓ Выбор · Enter Подготовить без показа")}</div>
    </>}
  </section>
}
