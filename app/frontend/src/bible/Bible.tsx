import { uiText } from '../i18n.ts'
import { Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { importBible } from '../transport/bible'
import type { Verse } from '../protocol'
import { VerseSearch } from './VerseSearch'
import type { VersePlan } from './VerseList'

interface Props {
  onSelect: (verse: Verse) => void
  focus: boolean
  canImport: boolean
  searchRequest?: {query?:string}
  central?: boolean
  plan?: VersePlan
  onImported?: () => void
  compact?: boolean
  onSearching?: (active: boolean) => void
  onConfirm?: () => void
}

export function Bible({ searchRequest, onSelect, focus, canImport, compact = false, central, plan, onImported, onSearching, onConfirm }: Props) {
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)
  // После импорта поиск создаётся заново. Уже выполненный запрос из общего поиска он не повторяет.
  const [answered, setAnswered] = useState<Props['searchRequest']>()
  const file = useRef<HTMLInputElement>(null)

  async function importFile(selected: File | undefined) {
    if (!selected) return
    setBusy(true)
    setFeedback(uiText("Импортируем перевод…"))
    try {
      const module = /\.(sqlite3|zip)$/i.test(selected.name)
      if (!module && !/\.json$/i.test(selected.name) && selected.type !== 'application/json')
        throw new Error(uiText("Выберите файл Библии в формате JSON, SQLite или ZIP."))
      if (module && selected.size > 100 * 1024 * 1024) throw new Error(uiText("Размер файла превышает 100 МиБ."))
      if (!module && selected.size > 30_000_000) throw new Error(uiText("Файл должен быть меньше 30 МБ."))
      const data: unknown = module ? selected : JSON.parse(await selected.text())
      let result = await importBible(data)
      if ('exists' in result) {
        if (!window.confirm(`${uiText("Перевод «")}${result.translation}${uiText("» уже есть. Заменить его?")}`)) {
          setFeedback(uiText("Импорт отменён."))
          return
        }
        result = await importBible(data, true)
      }
      if (!('count' in result)) throw new Error(uiText("Не удалось заменить перевод."))
      setFeedback(`${uiText("Импорт завершён. ")}${result.translation}${uiText(", стихов: ")}${result.count}`)
      onImported?.()
      setAnswered(searchRequest)
      setVersion(value => value + 1)
    } catch (error) {
      setFeedback(error instanceof SyntaxError ? uiText("Выберите файл Библии в формате JSON, SQLite или ZIP.")
        : error instanceof TypeError ? uiText("Нет связи с сервером. Проверьте список переводов и повторите импорт.")
        : (error as Error).message)
    } finally {
      setBusy(false)
      if (file.current) file.current.value = ''
    }
  }

  return <div className="bible-tools">
    <VerseSearch key={version} searchRequest={searchRequest === answered ? undefined : searchRequest} central={central} plan={plan} focus={focus} compact={compact} onSelect={onSelect}
      onSearching={onSearching} onConfirm={onConfirm}/>
    {!compact && <>
      <input type="file" accept=".json,application/json,.sqlite3,.zip" ref={file} hidden
        onChange={event => void importFile(event.target.files?.[0])}/>
      <button className="button import-button" title={uiText("Импорт перевода из JSON, SQLite или ZIP")} type="button" disabled={busy || !canImport} onClick={() => file.current?.click()}>
        <Upload size={15}/>{uiText(" Импорт перевода")}
      </button>
      {feedback && <p className="muted" role="status" style={{ flexBasis: '100%', overflowWrap: 'anywhere' }}>{feedback}</p>}
    </>}
  </div>
}
