import { uiText } from '../i18n.ts'
import { displayVerse } from '../display/verseLayout'
import { ChapterLink } from '../bible/BibleSession'
import { ChevronLeft, ChevronRight, EyeOff, History, Monitor, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Material, ScriptureText, Verse, VerseTemplate } from '../protocol'
import { useVerseNeighbors } from './useVerseNeighbors'
import './verse-navigator.css'

export function verseMaterial(verse: ScriptureText, label = false): Material {
  const { reference, translation, text } = verse
  const full = label && translation ? reference + ' · ' + translation : reference
  return { kind: 'scripture', parallel_text:verse.parallel_text, parallel_translation:verse.parallel_translation, title: reference.slice(0, 100), text, translation,
    reference: full.length <= 120 ? full : reference }
}

type Props = {
  current?: ScriptureText | null
  enabled: boolean
  template?: VerseTemplate
  onShow: (verse: Verse) => void
  onDismiss?: () => void
}

function hint(verse: Verse | null | undefined) {
  return verse ? verse.reference + ' · ' + displayVerse(verse).text : uiText("Нет соседнего стиха в этом переводе")
}

export function VerseNavigator({ current, enabled, template, onShow, onDismiss }: Props) {
  const [history, setHistory] = useState<Verse[]>([])
  const [expanded, expand] = useState(false)
  const { reference, translation, text, loaded, rows, active, previous, next, reload } = useVerseNeighbors(current, template)

  useEffect(() => {
    if (!active) return
    const { current: verse } = active
    setHistory(items => [verse, ...items.filter(item => item.reference !== verse.reference ||
      item.translation !== verse.translation)].slice(0, 9))
  }, [active])

  const recent = history.filter(item => item.reference !== active?.current.reference ||
    item.translation !== active?.current.translation)
  if (!current && !recent.length) return null

  return <section className="verse-nav" data-loading={Boolean(reference && !loaded)} aria-label={uiText("Навигация по Писанию")}>
    <div className="verse-nav-line">
      {reference && <>
        {translation && current && <ChapterLink verse={{...current,reference,translation}}/>}
        <span className="verse-target"><Monitor size={16}/>{onDismiss ? uiText("В программе") : uiText("Сейчас")}</span>
        <div className="verse-location">
          <strong title={current ? displayVerse(current).text : text}>{reference}</strong>
          {rows && (rows.length > 1 || (!active && rows.length === 1))
            ? <select aria-label={uiText("Показать в другом переводе")} title={uiText("Показать эту ссылку в выбранном переводе")}
              disabled={!enabled} value={active?.current.translation ?? ''}
              onChange={event => {
                const chosen = rows.find(row => row.current.translation === event.target.value)
                if (chosen) onShow(chosen.current)
              }}>
              {!active && <option value="" disabled>{uiText("Выбрать перевод")}</option>}
              {rows.map(row => <option key={row.current.translation}>{row.current.translation}</option>)}
            </select>
            : <small>{active?.current.translation ?? (!loaded ? translation || uiText("Поиск…") : rows ? uiText("Нет точного совпадения") : uiText("Сбой загрузки"))}</small>}
        </div>
      </>}
      {loaded && !rows && <button type="button" title={uiText("Ошибка загрузки. Повторить поиск")} aria-label={uiText("Повторить поиск")}
        onClick={reload}><RefreshCw size={15}/></button>}
      {recent.length > 0 && <button type="button" aria-label={uiText("История стихов")} aria-expanded={expanded}
        title={uiText("История стихов")} onClick={() => expand(!expanded)}><History size={16}/>{!current && uiText("Недавние стихи")}</button>}
      {reference && onDismiss && <button type="button" className="verse-dismiss" title={uiText("Снять стих с программы")}
        aria-label={uiText("Снять стих с программы")} disabled={!enabled} onClick={onDismiss}><EyeOff size={16}/></button>}
    </div>
    {reference && <div className="verse-steps">
      <button type="button" aria-label={uiText("Предыдущий стих")} title={hint(previous)}
        disabled={!enabled || !previous} onClick={() => previous && onShow(previous)}>
        <ChevronLeft size={19}/>{uiText("Назад")}
      </button>
      <button type="button" aria-label={uiText("Следующий стих")} title={hint(next)}
        disabled={!enabled || !next} onClick={() => next && onShow(next)}>
        {uiText("Дальше")}<ChevronRight size={19}/>
      </button>
    </div>}
    {expanded && recent.slice(0, 8).map((item, index) =>
      <button className="verse-recent" type="button" disabled={!enabled} key={index}
        title={hint(item)} onClick={() => { expand(false); onShow(item) }}>
        <strong>{item.reference}</strong><span>{item.translation}</span>
      </button>)}
  </section>
}
