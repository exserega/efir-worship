import { useProtected } from '../presentation/serviceGuard'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Copy, Ellipsis, EyeOff, ImagePlus, Monitor, Pencil, Plus, QrCode, Trash2 } from 'lucide-react'
import type { Command, State } from '../protocol'
import { uniqueName } from '../stage/layout'
import { PropCanvas } from '../props/PropCanvas'
import { qrCollection } from '../props/types'
import type { PropOperation } from '../props/types'
import { addPicture, hasPicture, newSlide, permanentUrl } from './qr-files'
import type { Draft, QrSlide } from './qr-files'
import { QrStudio } from './QrStudio'
import './qr-slides.css'

type Props = {
  state: State
  enabled: boolean
  command: (op: Command) => Promise<boolean>
  url: string
  running: boolean
  error?: string
}

const selectionKey = 'efir.translation.slide'
const addressKey = 'efir.translation.url'
type Choice = 'ready' | 'photo' | 'auto'

export function QrSlides({state, enabled, command, url, running, error}: Props) {
  const slides = state.props?.filter((item): item is QrSlide => !!item.qr) ?? []
  const [selection, select] = useState(() => localStorage.getItem(selectionKey))
  const active = state.program.layers?.props?.find(cue => cue.prop.qr)?.prop
  const chosen = slides.find(p => p.id === selection) ?? slides.find(p => p.id === active?.id) ?? slides[0]
  const publicUrl = permanentUrl(url || chosen?.qr.url || localStorage.getItem(addressKey) || '')
  const outdated = chosen && publicUrl && chosen.qr.url !== publicUrl
  const selectedLive = active?.id === chosen?.id
  const audience = state.outputs.audience
  const held = audience.held_layers?.props?.find(cue => cue.prop.qr)?.prop
  const visible = state.armed && audience.enabled && !audience.black
  const locked = useProtected()
  const [draft, edit] = useState<Draft>()
  const [preview, setPreview] = useState(false)
  const [message, report] = useState('')
  const [busy, wait] = useState(false)
  const [missing, markMissing] = useState(false)
  const menu = useRef<HTMLDialogElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const choice = useRef<Choice>('ready')

  useEffect(() => {
    if (url && publicUrl) localStorage.setItem(addressKey, publicUrl)
  }, [url, publicUrl])
  useEffect(() => {
    markMissing(false)
    if (chosen) return hasPicture(chosen, () => markMissing(true))
  }, [chosen?.blocks[0]?.asset_id])

  function choose(id: string) {
    select(id)
    localStorage.setItem(selectionKey, id)
    report('')
  }
  function close() {
    edit(undefined)
    setPreview(false)
    report('')
  }
  function openFile(mode: Choice) {
    choice.current = mode
    menu.current?.close()
    file.current?.click()
  }
  function open(item?: QrSlide, show = false) {
    menu.current?.close()
    report('')
    setPreview(show)
    if (item) {
      const next = show || item.qr.mode === 'ready' ? item : {...item, qr:{...item.qr,url:publicUrl}}
      edit({item:next, previous:item})
    } else edit({item:newSlide(publicUrl,uniqueName(slides,'Перевод'))})
  }
  async function upload(image: File, mode: Choice, current?: Draft) {
    if (!enabled || busy) return
    report('')
    wait(true)
    try {
      const name = image.name.replace(/\.[^.]+$/,'').trim().slice(0,73) || 'Перевод'
      const start = current ?? {item:newSlide(publicUrl,uniqueName(slides,name))}
      edit(await addPicture(image,mode,start,publicUrl))
    } catch (e) { report((e as Error).message) }
    finally { wait(false) }
  }
  async function send(operation: PropOperation) {
    if (!enabled || busy) return false
    wait(true)
    report('')
    try {
      const done = await command({action:'prop_edit', operation})
      if (!done) report('Проверьте соединение и наличие файла.')
      return done
    } finally { wait(false) }
  }
  async function save(copy: boolean) {
    if (!draft) return
    const {item,previous} = draft
    const name = item.name.trim()
    const prop = {...item, qr:{...item.qr,url:permanentUrl(item.qr.url)},
      name:copy ? uniqueName(slides,name) : name, id:copy ? crypto.randomUUID() : item.id}
    if (await send({kind:'save',prop,previous:copy ? undefined : previous})) {
      choose(prop.id)
      close()
    }
  }
  async function remove() {
    menu.current?.close()
    if (!confirm('Удалить вариант «'+chosen.name+'»? Файл останется в медиатеке.')) return
    if (await send({kind:'delete', id:chosen.id})) choose('')
  }
  async function copyLink() {
    menu.current?.close()
    try { await navigator.clipboard.writeText(publicUrl); report('Ссылка скопирована') }
    catch { report('Не удалось скопировать ссылку. '+publicUrl) }
  }
  const hide = () => active && void send({kind:'hide', id:active.id})
  const show = () => void send({kind:'show',id:chosen.id,collection:qrCollection,replace_qr:active?.id})
  const disabled = !enabled || busy
  const notice = message && error ? error : message
  const frozen = audience.frozen && (held || active)
  const warning = !state.armed || !audience.enabled ? 'Выход зала выключен' : audience.black ? 'Зал затемнён'
    : frozen ? 'Удержание · ' + (held ? held.name : 'QR скрыт') : ''

  return <section className="qr-slides" aria-label="Слайды с QR" onDragOver={e => {
    if (e.dataTransfer.types.includes('Files')) { e.stopPropagation(); e.preventDefault() }
  }} onDrop={e => {
    e.preventDefault()
    e.stopPropagation()
    if (e.dataTransfer.files[0] && !draft) void upload(e.dataTransfer.files[0],'auto')
  }}>
    <input ref={file} hidden type="file" accept=".png,.jpg,.jpeg,.webp" onChange={e => {
      if (e.target.files?.[0]) void upload(e.target.files[0],choice.current)
      e.target.value = ''
    }}/>
    {!chosen ? <div className="qr-empty">
      <strong>Слайды с QR</strong>
      <button disabled={disabled} onClick={() => openFile('ready')}><QrCode size={18}/>Загрузить готовый слайд</button>
      <button disabled={disabled} onClick={() => openFile('photo')}><ImagePlus size={18}/>Добавить фото</button>
      <button className="qr-quiet" disabled={disabled} onClick={() => open()}>Создать без фото</button>
    </div> : <>
      <div className="qr-bar">
        <label>
          <span>{chosen.name}</span><ChevronDown size={17}/>
          <select aria-label="Выбрать слайд перевода" value={chosen.id} onChange={e => choose(e.target.value)}>
            {slides.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        <button aria-label="Действия со слайдом" title="Действия со слайдом" onClick={e => {
          const el = menu.current!
          el.showModal()
          const r = e.currentTarget.getBoundingClientRect()
          el.style.left = Math.max(4,r.right - el.offsetWidth) + 'px'
          el.style.top = Math.max(4, Math.min(r.bottom,innerHeight - el.offsetHeight - 4)) + 'px'
        }}><Ellipsis size={21}/></button>
      </div>
      <button className="qr-sample" aria-label="Просмотр слайда" aria-pressed={!!active && selectedLive}
        onClick={() => open(chosen,true)}>
        <PropCanvas item={chosen}/>
      </button>
      {active && !selectedLive && <button className="qr-hide" disabled={disabled} onClick={hide}>
        <EyeOff size={18}/><span>{visible && !frozen ? 'В зале' : 'В программе'} · {active.name}</span>Снять
      </button>}
      {missing || outdated ? <button className="qr-repair" disabled={disabled} onClick={() => open(chosen)}>
        {missing ? 'Нет файла · Восстановить' : 'Адрес изменился · Обновить'}
      </button> : null}
      {active && selectedLive ?
        <button className="qr-command qr-hide" disabled={disabled} onClick={hide}><EyeOff size={19}/>Снять QR с экрана</button>
        : <button className="qr-command" data-primary={running} disabled={disabled || missing || !!outdated} onClick={show}>
          <Monitor size={19}/>{active ? 'Заменить в зале' : 'Показать QR в зале'}
        </button>}
      {warning && <p role="status">{warning}</p>}
      {!url && <p role="status">Доступность ссылки не проверена</p>}
      <dialog className="qr-menu" ref={menu} aria-label="Действия со слайдом" onKeyDown={e => e.stopPropagation()}
        onClick={e => { if (e.target === menu.current) menu.current.close() }}>
        <button disabled={disabled} onClick={() => openFile('ready')}><QrCode/>Добавить готовый слайд</button>
        <button disabled={disabled} onClick={() => openFile('photo')}><ImagePlus/>Добавить фото</button>
        <button disabled={disabled} onClick={() => open()}><Plus/>Создать без фото</button>
        <button disabled={disabled} onClick={() => open(chosen)}><Pencil/>Изменить</button>
        <button disabled={!publicUrl} onClick={() => void copyLink()}><Copy/>Копировать ссылку</button>
        <button disabled={disabled || locked || selectedLive} onClick={() => void remove()}><Trash2/>Удалить вариант</button>
      </dialog>
    </>}
    {!draft && (notice || busy) && <p role="status">{notice || 'Подождите…'}</p>}
    {draft && <QrStudio draft={draft} url={publicUrl} enabled={enabled} preview={preview}
      message={notice} change={edit} close={close} save={save} busy={busy}
      load={f => void upload(f,draft.item.qr.mode === 'ready' ? 'ready' : 'photo',draft)}/>}
  </section>
}
