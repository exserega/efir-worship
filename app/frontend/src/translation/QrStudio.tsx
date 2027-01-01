import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { ImagePlus, Save, X } from 'lucide-react'
import { PropCanvas } from '../props/PropCanvas'
import type { QrDesign } from '../props/types'
import { permanentUrl } from './qr-files'
import type { Draft, QrSlide } from './qr-files'
import './qr-studio.css'

type Props = {
  draft: Draft
  url: string
  busy: boolean
  enabled: boolean
  message: string
  change: (next: Draft) => void
  close: () => void
  save: (copy: boolean) => void
  load: (file: File) => void
  preview: boolean
}

const placement = [[uiText("Слева"),5],[uiText("В центре"),50],[uiText("Справа"),95]] as const

export function QrStudio({draft, url, busy, enabled, message, change, close, save, load, preview}: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const [wide, setWide] = useState(true)
  const [verified, confirm] = useState(false)
  const {item, previous} = draft
  const {qr} = item
  const ready = qr.mode === 'ready'
  const link = permanentUrl(qr.url)
  const stale = !!url && url !== link
  const allowed = enabled && !busy && item.name.trim() && link && !stale && (!draft.verify || verified)
  useEffect(() => { dialog.current?.showModal() }, [])
  useEffect(() => { confirm(false) }, [item.blocks[0]?.asset_id, qr.url])
  function patch(changes: Partial<QrSlide>) {
    change({...draft, item:{...item,...changes}})
  }
  function design(update: Partial<QrDesign>) {
    patch({qr:{...qr,...update}})
  }
  function move(e: PointerEvent) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const frame = e.currentTarget.getBoundingClientRect()
    const side = Math.min(frame.width, frame.height) * qr.size / 100
    const percent = (length: number, point: number) =>
      Math.round(Math.max(0, Math.min(1, (point - length * .03 - side / 2) / (length * .94 - side))) * 100)
    design({position:percent(frame.width, e.clientX - frame.left), vertical:percent(frame.height, e.clientY - frame.top)})
  }

  return <dialog className="qr-studio" ref={dialog} aria-label={preview ? uiText("Просмотр слайда") : uiText("Слайд перевода")}
    onCancel={e => {e.preventDefault(); if (!busy) close()}} onKeyDown={e => e.stopPropagation()}
    onDragOver={e => e.preventDefault()} onDrop={e => {
      e.stopPropagation()
      e.preventDefault()
      if (!preview && !busy && e.dataTransfer.files[0]) load(e.dataTransfer.files[0])
    }}>
    <div className="qr-heading">
      <strong>{preview ? item.name : uiText("Слайд перевода")}</strong>
      <div className="qr-choices">
        <button aria-pressed={wide} onClick={() => setWide(true)}>LED 8∶3</button>
        <button aria-pressed={!wide} onClick={() => setWide(false)}>16∶9</button>
      </div>
      <button aria-label={uiText("Закрыть")} disabled={busy} onClick={close}><X size={19}/></button>
    </div>
    <div className="qr-scroll">
      <div className="qr-board" data-movable={!preview && !ready} style={{aspectRatio:wide ? '8/3' : '16/9'}}
        onPointerDown={e => {
          if (!preview && !ready && e.button === 0) { e.currentTarget.setPointerCapture(e.pointerId); move(e) }
        }} onPointerMove={move}>
        <PropCanvas item={item}/>
      </div>
      {!preview && <fieldset disabled={busy}>
        <div className="qr-row">
          <label className="qr-grow">{uiText("Название")}
            <input autoComplete="off" maxLength={80} value={item.name} onChange={e => patch({name:e.target.value})}/>
          </label>
          <input hidden type="file" ref={file} accept=".jpg,.jpeg,.png,.webp" onChange={e => {
            if (e.target.files?.[0]) load(e.target.files[0])
            e.target.value = ''
          }}/>
          <button onClick={() => file.current?.click()}><ImagePlus size={18}/>
            {ready ? uiText("Заменить слайд") : qr.mode === 'plain' ? uiText("Добавить фото") : uiText("Заменить фото")}
          </button>
        </div>
        {!ready && <>
          <div className="qr-row">
            <label className="qr-grow">{uiText("Подпись")}
              <input maxLength={48} placeholder={uiText("Без подписи")} value={qr.caption} onChange={e => design({caption:e.target.value})}/>
            </label>
            {qr.mode === 'photo' && <label>{uiText("Фон")}
              <select value={item.blocks[0].fit} onChange={e => patch({blocks:[{...item.blocks[0], fit:e.target.value as 'contain'|'cover'}]})}>
                <option value="cover">{uiText("Заполнить")}</option>
                <option value="contain">{uiText("Вписать")}</option>
              </select>
            </label>}
          </div>
          <div className="qr-row">
            <div className="qr-choices">
              {placement.map(([name,position]) => <button key={name} aria-pressed={position === qr.position}
                onClick={() => design({position, vertical:50})}>{name}</button>)}
            </div>
            <label className="qr-grow">{uiText("Размер QR")}
              <input type="range" min="30" max="90" value={qr.size} onChange={e => design({size:+e.target.value})}/>
            </label>
            {qr.mode === 'photo' && <label className="qr-grow">{uiText("Затемнение фона")}
              <input type="range" min="0" max="90" value={qr.darkness} onChange={e => design({darkness:+e.target.value})}/>
            </label>}
          </div>
        </>}
        {url ? <p className="qr-url">{url}</p> : <label>{uiText("Постоянная ссылка перевода")}
          <input type="url" value={qr.url} maxLength={512} onChange={e => design({url:e.target.value})} placeholder="https://…/translate/"/>
        </label>}
        {draft.verify && <label className="qr-confirm">
          <input type="checkbox" checked={verified} onChange={e => confirm(e.target.checked)}/>
          {uiText("Проверил QR телефоном. Открывается постоянная ссылка перевода.")}
        </label>}
        {stale && <p role="alert">{ready ? uiText("Адрес изменился. Загрузите слайд с новым QR.") : uiText("Адрес изменился. Откройте редактор заново.")}</p>}
        {!link && <p role="alert">{uiText("Укажите постоянную ссылку без кода сеанса и параметров.")}</p>}
        {message && <p role="alert">{message}</p>}
      </fieldset>}
    </div>
    {!preview && <div className="qr-footer">
      <button disabled={busy} onClick={close}>{uiText("Отмена")}</button>
      {previous && <button disabled={!allowed} onClick={() => save(true)}>{uiText("Сохранить как новый")}</button>}
      <button className="qr-primary" disabled={!allowed} onClick={() => save(false)}><Save size={17}/>{busy ? uiText("Подождите…") : uiText("Сохранить")}</button>
    </div>}
  </dialog>
}
