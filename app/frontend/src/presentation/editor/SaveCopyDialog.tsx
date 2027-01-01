import { uiText } from '../../i18n.ts'
import { useState } from 'react'
import type { Command, Slide, State } from '../../protocol'
import { alignForSave } from '../../display/textRuns'
import { Changes, DraftDialog } from './DraftDialog'

interface Props {
  state: State
  presentation: string
  id: string
  original: Slide[]
  slides: Slide[]
  command: (payload: Command) => Promise<boolean>
  enabled: boolean
  error: string
  cancel: () => void
  saved: () => void
  close: () => void
}

export function SaveCopyDialog({ state, presentation, id, original, slides, command, enabled, error, cancel, saved, close }: Props) {
  const [title, rename] = useState(() => {
    const used = new Set(state.library?.presentations.map(item => item.title))
    const base = presentation.slice(0, 82).trim() + uiText(" — копия")
    let candidate = base
    for (let i = 2; used.has(candidate); i++) candidate = base + ' ' + i
    return candidate
  })
  const [busy, wait] = useState(false)
  const [done, finish] = useState(false)
  const current = state.library?.presentation_id === id
  async function save() {
    if (busy || !enabled || !title.trim()) return
    wait(true)
    try {
      if (await command({ action:'library', operation:{ kind:'save_draft_copy', id, title:title.trim(),
        slides:slides.map(alignForSave) } })) {
        saved()
        finish(true)
      }
    } finally { wait(false) }
  }
  if (done) return <DraftDialog key="saved" title={uiText("Копия сохранена")} cancel={close}>
    <strong>{title.trim()}</strong>
    <p>{uiText("Копия доступна в библиотеке. План и показ остались прежними.")}</p>
    <footer><button data-focus className="button primary" onClick={close}>{uiText("Вернуться к пульту")}</button></footer>
  </DraftDialog>
  return <DraftDialog title={uiText("Сохранить отдельную копию?")} busy={busy} cancel={cancel}>
    <strong>{presentation}</strong>
    <p>{current ? uiText("Оригинал изменился.") : uiText("Сейчас открыта другая презентация.")}{uiText(" В библиотеку добавится новая презентация. Оригинал, план и кадр в зале сохранятся.")}</p>
    {current && <Changes current={state.plan} slides={slides} original={original}/>}
    <label>{uiText("Название копии")}<input data-focus disabled={busy} maxLength={100} value={title}
      onChange={e => rename(e.target.value)}/></label>
    {error && <p role="alert">{error}</p>}
    <footer>
      <button className="button" disabled={busy} onClick={cancel}>{uiText("Продолжить правку")}</button>
      <button className="button primary" disabled={!enabled || busy || !title.trim()}
        onClick={() => void save()}>{busy ? uiText("Сохраняем…") : uiText("Сохранить копию")}</button>
    </footer>
  </DraftDialog>
}
