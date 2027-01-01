import { uiText, uiLocale } from '../../i18n.ts'
import { useEffect, useState, type ComponentProps } from 'react'
import { SlideEditor } from '../SlideEditor'
import { availableDrafts, takeDraft, type Draft } from './draftStore'
import { Changes, DraftDialog, sameDeck } from './DraftDialog'

function date(draft: Draft) {
  return new Date(draft.updated).toLocaleString(uiLocale)
}

export function EditorSession(props: ComponentProps<typeof SlideEditor>) {
  const [opening] = useState(props)
  const [pending, setPending] = useState<Draft[]>()
  const [recovered, restore] = useState<Draft>()
  const [index, select] = useState(0)
  const [busy, wait] = useState(false)
  const [discard, confirm] = useState(false)
  const [warning, warn] = useState('')
  const [error, report] = useState('')
  useEffect(() => {
    let finished = false
    const timeout = window.setTimeout(unavailable, 2500)
    function unavailable() {
      if (finished) return
      finished = true
      warn(uiText("Не удалось проверить локальные черновики. Открыта версия из библиотеки."))
      setPending([])
    }
    async function load() {
      const { drafts, damaged } = await availableDrafts(opening.state.library_id + '/' + opening.presentationId)
      if (finished) return
      if (damaged) warn(uiText("Один из черновиков повреждён. Его данные оставлены на этом ПК."))
      // Сервер мог подтвердить запись уже после закрытия окна.
      const remaining = drafts.filter(draft => {
        if (draft.song || !sameDeck(draft.slides, opening.slides)) return true
        void takeDraft(draft).catch(() => {})
        return false
      })
      finished = true
      setPending(remaining)
    }
    if (opening.presentationId) void load().catch(unavailable)
    else { finished = true; setPending([]) }
    return () => { finished = true; clearTimeout(timeout) }
  }, [opening])

  if (!pending) return <DraftDialog loading title={uiText("Проверяем черновики…")} cancel={props.onClose}>
    <button data-focus className="button" onClick={props.onClose}>{uiText("Отмена")}</button>
  </DraftDialog>
  const item = pending[index]
  if (!item) return <SlideEditor {...props} libraryId={opening.state.library_id} slides={opening.slides} presentation={opening.presentation}
    recovered={recovered} storageWarning={warning} startSong={recovered ? !!recovered.song : props.startSong}
    reflow={!recovered && props.reflow}/>
  const current = props.state.library_id === opening.state.library_id && props.state.library?.presentation_id === opening.presentationId ? props.slides : undefined
  const conflict = !current || !sameDeck(item.before, current)
  async function choose(remove: boolean) {
    if (busy) return
    wait(true)
    const id = crypto.randomUUID()
    try {
      await takeDraft(item, remove ? undefined : id)
      if (remove) {
        setPending(pending!.filter(row => row !== item))
        select(0)
        confirm(false)
      } else {
        restore({ ...item, id })
        setPending([])
      }
    } catch {
      report(uiText("Не удалось открыть или удалить черновик. Проверьте другие окна и свободное место на диске."))
    } finally { wait(false) }
  }
  return <DraftDialog title={discard ? uiText("Удалить локальный черновик?") : uiText("Найдены несохранённые правки")}
    key={discard ? 'discard' : 'review'} busy={busy} cancel={() => discard ? confirm(false) : props.onClose()}>
    <strong>{opening.presentation}</strong>
    {pending.length === 1 ? <p>{uiText("На этом ПК · ")}{date(item)}</p> :
      <label>{uiText("Черновики на этом ПК")}<select disabled={busy || discard} value={index}
        onChange={e => { select(+e.target.value); report('') }}>
        {pending.map((row, i) => <option key={row.id} value={i}>{date(row)}{uiText(" · Слайдов · ")}{row.slides.length}</option>)}
      </select></label>}
    {discard ? <p>{uiText("Вернуть эти правки будет нельзя. Оригинал в библиотеке сохранится.")}</p> :
      conflict ? <p className="draft-warning">{current ? uiText("Оригинал изменился.") : uiText("Открыта другая презентация.")}{uiText(" После восстановления правки можно сохранить отдельной копией.")}</p> :
        <p>{uiText("Правки откроются в редакторе. Оригинал и кадр в зале останутся прежними.")}</p>}
    {item.song && <details open><summary>{uiText("Текст до разбивки")}</summary>
      <p className="draft-lyrics">{[item.song.input, item.song.translation].filter(Boolean).join('\n\n')}</p>
    </details>}
    {current && <Changes current={current} slides={item.slides} original={item.before}/>}
    {error && <p role="alert">{error}</p>}
    {discard ? <footer>
      <button className="button discard" disabled={busy} onClick={() => void choose(true)}>{uiText("Удалить черновик")}</button>
      <button data-focus className="button" disabled={busy} onClick={() => confirm(false)}>{uiText("Отмена")}</button>
    </footer> : <footer>
      <button className="button discard" disabled={busy} onClick={() => confirm(true)}>{uiText("Отбросить…")}</button>
      <button className="button" disabled={busy} onClick={() => setPending([])}>{uiText("Открыть оригинал")}</button>
      <button data-focus className="button primary" disabled={busy} onClick={() => void choose(false)}>{uiText("Восстановить")}</button>
    </footer>}
  </DraftDialog>
}
