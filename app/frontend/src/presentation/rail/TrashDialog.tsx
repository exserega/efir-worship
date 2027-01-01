import { uiText, uiLocale } from '../../i18n.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { RefreshCw, RotateCcw, Search, Trash2, X } from 'lucide-react'
import { readTrash, type TrashItem } from '../../transport/trash'
import type { LibraryCommand } from '../libraryProtocol'
import { useProtected } from '../serviceGuard'
import './trash.css'

type Props = { command: LibraryCommand; enabled: boolean; error: string }
const stamp = new Intl.DateTimeFormat(uiLocale, { dateStyle:'short', timeStyle:'short' })

const plural = new Intl.PluralRules('ru')
function count(value: number, one: string, few: string, many: string) {
  const form = plural.select(value)
  return value + ' ' + (form === 'one' ? one : form === 'few' ? few : many)
}

export function TrashButton(props: Props) {
  const [open, show] = useState(false)
  return <>
    <button type="button" onClick={() => show(true)}
      aria-haspopup="dialog" aria-label={uiText("Корзина")} title={uiText("Корзина · Посмотреть удалённые материалы")}>
      <Trash2 size={15}/>{uiText("Корзина")}
    </button>
    {open && <TrashDialog {...props} close={() => show(false)}/>}
  </>
}

function TrashDialog({ command, enabled, error, close }: Props & { close: () => void }) {
  const modal = useRef<HTMLDialogElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const [items, setItems] = useState<TrashItem[]>([])
  const [query, filter] = useState('')
  const [request, reload] = useState(0)
  const [loading, wait] = useState(true)
  const [failure, report] = useState<'load' | 'restore'>()
  const [pending, send] = useState('')
  const [notice, inform] = useState('')
  const locked = useProtected()
  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    search.current?.focus()
    return () => node.close()
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    readTrash(controller.signal).then(rows => {
      if (!controller.signal.aborted) setItems(rows)
    }).catch(() => {
      if (!controller.signal.aborted) report('load')
    }).finally(() => {
      if (!controller.signal.aborted) wait(false)
    })
    return () => controller.abort()
  }, [request])

  async function restore(item: TrashItem) {
    if (!enabled || pending || locked) return
    inform('')
    report(undefined)
    send(item.entry)
    try {
      if (!await command({kind:'restore_presentation', entry:item.entry})) {
        report('restore')
        return
      }
      setItems(rows => rows.filter(row => row.entry !== item.entry))
      inform('«' + item.title + uiText("» снова в библиотеке. План остался прежним."))
      search.current?.focus()
    } catch {
      report('restore')
    } finally {
      send('')
    }
  }

  const key = query.trim().toLowerCase().replaceAll('ё','е')
  const found = items.filter(row => [row.title, row.preview, row.folder ?? uiText("Без папки")].some(
    value => value.toLowerCase().replaceAll('ё','е').includes(key)))
  return createPortal(<dialog ref={modal} className="trash-dialog" aria-labelledby="trash-heading"
    onCancel={e => { e.preventDefault(); if (!pending) close() }}
    onKeyDown={e => {
      e.stopPropagation()
      if (e.key === 'Escape') {
        e.preventDefault()
        if (!pending) close()
      }
    }}>
    <header>
      <h2 id="trash-heading">{uiText("Корзина")}</h2>
      <button className="icon-button" aria-label={uiText("Обновить корзину")} title={uiText("Обновить корзину")}
        disabled={loading || !!pending} onClick={() => {
          report(undefined); inform(''); wait(true); reload(n => n + 1)
        }}><RefreshCw size={16}/></button>
      <button className="icon-button" aria-label={uiText("Закрыть корзину")} disabled={!!pending}
        onClick={close}><X size={19}/></button>
    </header>
    <label><Search size={16}/><input type="search" ref={search} aria-label={uiText("Поиск в корзине")}
      placeholder={uiText("Название, начало текста или папка")} value={query}
      onChange={e => filter(e.currentTarget.value)}/></label>
    {failure && <p role="alert">{failure === 'load' ? uiText("Не удалось открыть корзину. Проверьте связь и обновите список.")
      : error || uiText("Не удалось вернуть материал. Обновите список.")}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading ? <p role="status">{uiText("Открываем корзину…")}</p> : failure !== 'load' && (
      !found.length ? <p className="trash-empty">{items.length ? uiText("Совпадений нет. Измените запрос.") :
        uiText("Корзина пуста. Здесь появятся удалённые из библиотеки песни и презентации.")}</p> :
      <ul aria-label={uiText("Удалённые материалы")}>{found.map(item =>
        <li key={item.entry}>
          <div>
            <strong>{item.title}</strong>
            {item.preview && <p title={item.preview}>{item.preview}</p>}
            <small>{stamp.format(item.deleted_ms)} · {item.folder ?? uiText("Без папки")} · {count(item.slides,uiText("слайд"),uiText("слайда"),uiText("слайдов"))}
              {item.versions > 0 && ' · ' + count(item.versions,uiText("версия"),uiText("версии"),uiText("версий"))}</small>
          </div>
          <button className="button" disabled={!enabled || locked || !!pending}
            aria-label={uiText("Вернуть «") + item.title + '»'} onClick={() => void restore(item)}>
            <RotateCcw size={15}/>{pending === item.entry ? uiText("Возвращаем…") : uiText("Вернуть")}
          </button>
        </li>)}</ul>
    )}
    <footer>{locked ? uiText("В режиме служения корзина доступна только для просмотра.") :
      uiText("Материал вернётся в библиотеку вместе с историей. В план его можно добавить отдельно.")}</footer>
  </dialog>, document.body)
}
