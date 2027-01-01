import { uiText } from '../i18n.ts'
import { Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { canLocate, originalFile, sameRecording, type Original } from '../transport/mediaOrigins'
import type { MediaAsset } from './types'

export function OriginalFile({ file, replace }: { file: MediaAsset; replace: React.ReactNode }) {
  const source = file.source_id ?? file.id
  const [record, setRecord] = useState<Original>()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => {
    let active = true
    void originalFile(source, 'read').then(result => { if (active) setRecord(result) })
    return () => { active = false; pending.current?.abort() }
  }, [source])

  async function locate(selected: File) {
    setBusy(true)
    setNote('')
    const controller = new AbortController()
    pending.current = controller
    try {
      const matches = await sameRecording(file, selected, controller.signal)
      if (controller.signal.aborted) return
      if (!matches) {
        setNote(uiText("Содержимое отличается. Для смены записи нажмите «Заменить файл»."))
        return
      }
      const updated = await originalFile(source, 'link', selected)
      if (updated.available) {
        setRecord(updated)
        setNote(uiText("Путь сохранён на этом ПК."))
      } else setNote(updated.error || uiText("Не удалось сохранить путь."))
    } catch {
      setNote(uiText("Не удалось сравнить файлы. Проверьте доступ к ним."))
    } finally {
      setBusy(false)
    }
  }

  async function show() {
    setNote('')
    setBusy(true)
    setRecord(await originalFile(source, 'show'))
    setBusy(false)
  }

  return <div className="cue-property cue-original">
    <span>{uiText("Путь к файлу")}</span>
    <div>
      <div className="cue-path">
        <span className="original-path" title={record?.path}>{!canLocate ? uiText("Путь доступен в пульте Windows") :
          !record ? uiText("Чтение пути…") : record.path || record.error || uiText("Путь не сохранён на этом ПК")}</span>
        {canLocate && <button type="button" className="icon-button" aria-label={uiText("Открыть расположение исходного файла")}
          title={uiText("Показать исходный файл в Проводнике")} disabled={!record?.available || busy}
          onClick={() => void show()}><Search size={16}/></button>}
        {replace}
      </div>
      {record?.path && !record.available && <span className="original-missing">{uiText("Файл или диск недоступен")}</span>}
      {canLocate && <button type="button" className="original-link" disabled={!record || busy}
        title={uiText("После сверки путь сохранится сразу. Содержимое в «Эфире» останется прежним.")}
        onClick={() => picker.current?.click()}>{uiText("Указать файл…")}</button>}
      {canLocate && <input className="origin-picker" type="file" ref={picker} hidden onChange={e => {
        const picked = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (picked) void locate(picked)
      }}/>}
      {(busy || note) && <span role="status">{busy ? uiText("Проверка файла…") : note}</span>}
    </div>
  </div>
}
