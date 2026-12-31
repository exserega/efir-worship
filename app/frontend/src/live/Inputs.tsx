import { Camera, Globe, Plus, Radio, Smartphone, Trash2 } from 'lucide-react'
import { approve, disconnect, type Kind, type Source } from '../transport/liveInputs'
import { InputInvitation } from './InputInvitation'
import { InputPicture } from './InputPicture'
import { blank, useInputEditor } from './useInputEditor'
import './inputs.css'

const choices = [
  ['phone', 'Телефон по QR', Smartphone], ['ndi', 'NDI', Radio],
  ['windows', 'Камера Windows', Camera], ['web', 'Веб-страница', Globe],
] as const

/** Создание источника в окне вставки на слайд. Страница настроек использует VideoEditor. */
export function Inputs({ initial, onSelect }: { initial?: Kind; onSelect?: (source: Source) => void }) {
  const editor = useInputEditor({ initial, listed: false })
  const { draft, set, change, cards, refreshCards, devices, senders, error, fail, busy, signal, report,
    received, mark, stored, phase, active, dirty, web, phone, defaultName, valid, help, inputs,
    connections, phases } = editor
  const { id, kind, address, ip } = draft
  return <div className="live-inputs">
    <div className="live-picker">
      <select aria-label="Сохранённые источники" value={stored ? id : ''} disabled={busy}
        onChange={e => change(editor.sources.find(item => item.id === e.target.value) ?? blank(kind))}>
        {!stored && <option value="">Новый источник</option>}
        {inputs.map(item => <option key={item.id} value={item.id}>
          {item.name}{connections.has(item.id) ? (phases.get(item.id)?.url ? ' · ожидание' : ' · подключён') : ''}
        </option>)}
      </select>
      <button type="button" disabled={busy} onClick={() => change(blank(kind))}><Plus size={16}/>Добавить</button>
      {stored && <button type="button" className="live-remove" aria-label="Удалить источник"
        title="Удалить источник" disabled={active || busy}
        onClick={() => editor.remove(() => change(inputs.find(item => item.id !== id) ?? blank(kind)))}>
        <Trash2 size={16}/></button>}
    </div>
    <div className="input-types">{choices.filter(([code]) =>
      initial ? (initial === 'web') === (code === 'web') : true).map(([code, label, Icon]) =>
      <div className="input-type" key={code}>
        <button type="button" aria-pressed={kind === code}
          disabled={busy || active || !!stored && (code === 'web') !== (stored.kind === 'web')}
          onClick={() => {
            if (kind !== code) change({ ...blank(code), id, name:draft.name })
          }}><Icon size={16}/>{label}</button>
      </div>)}
    </div>
    <label>Название<input placeholder={phone ? 'Автоматически — ' + defaultName : web ? 'Например, часы' : 'Например, камера у сцены'} value={draft.name}
      maxLength={80} disabled={active} onChange={e => set({...draft,name:e.target.value})}/></label>
    {phone && !active && <details key={id} className="live-network">
      <summary>{!cards ? 'Поиск сети…' : !cards.length ? 'Сеть недоступна' :
        cards[0] === ip ? 'Сеть выбрана автоматически' : 'Сеть выбрана вручную'}</summary>
      <label>Адрес этого ПК<select disabled={!cards?.length} value={ip} onChange={e => set({...draft,ip:e.target.value})}>
        {cards?.map(card => <option key={card}>{card}</option>)}
      </select></label>
      {!!cards?.length && <button type="button" onClick={refreshCards}>Обновить адреса</button>}
    </details>}
    {phone && !active && cards && !cards.includes(ip) && <div className="live-control">
      <span role="status">{cards.length ? 'Выберите доступный адрес этого ПК.' :
        'Подключите ПК к сети по кабелю или Wi-Fi и обновите адреса.'}</span>
      <button type="button" onClick={refreshCards}>Обновить адреса</button>
    </div>}
    {kind === 'ndi' && <label>Дополнительный IP<input placeholder="Автопоиск в сети" disabled={active || busy}
      value={ip} onChange={e => set({...draft,ip:e.target.value})}/></label>}
    {!phone && !web && <div className="live-picker">
      <select aria-label="Устройство" disabled={active || busy} value={address}
        onChange={e => set({...draft,address:e.target.value})}>
        <option value="">{kind === 'windows' ? 'Камера по умолчанию' : 'Выберите источник NDI'}</option>
        {address && !senders.includes(address) && !devices.some(d => d.deviceId === address) &&
          <option value={address}>{kind === 'windows' ? 'Сохранённая камера' : address}</option>}
        {kind === 'windows' ? devices.map((d,i) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Камера ' + (i+1)}</option>)
          : senders.map(name => <option key={name}>{name}</option>)}
      </select>
      <button type="button" onClick={() => void editor.scan()} disabled={active || busy}>
        {busy ? 'Поиск…' : kind === 'windows' ? 'Найти камеры' : 'Найти NDI'}
      </button>
    </div>}
    {web && <><label>Страница<select value={address === 'efir:clock' ? 'clock' : 'url'}
        disabled={active} onChange={e => set({...draft,address:e.target.value === 'clock' ? 'efir:clock' : ''})}>
        <option value="clock">Часы и дата · без сети</option><option value="url">Адрес HTTPS</option>
      </select></label>
      {address !== 'efir:clock' && <label>Адрес<input value={address} disabled={active} placeholder="https://…"
        onChange={e => set({...draft,address:e.target.value})}/></label>}
    </>}
    <div className="live-control" ref={editor.controls}>
      {active ? <button type="button" onClick={() => { disconnect(id); report(false); mark(false) }}>Отключить</button> :
        <button className="live-primary" type="button" disabled={busy || !valid} onClick={() => editor.save(true)}>
          {phone ? 'Создать QR' : web ? 'Открыть страницу' : 'Подключить'}</button>}
      {!active && dirty && <button type="button" disabled={busy || !valid} onClick={() => editor.save(false)}>Сохранить</button>}
      {phase?.pending && <button className="live-primary" type="button" onClick={() => approve(id)}>Разрешить подключение</button>}
      {(!phone || phase) && <span role="status" data-ready={signal && active}>{signal && active ? 'Есть изображение' : received && active ? 'Нет сигнала' : phase?.status ?? 'Отключён'}</span>}
      {phase?.transport && <span className="live-help">{phase.transport}</span>}
    </div>
    {error && <p role="alert">{error}</p>}
    {phase?.url ? <InputInvitation key={phase.url} ref={editor.invitation} url={phase.url}
      certificate={phase.certificate} fail={fail}/> :
      active && <div className="live-sample"><InputPicture key={id} source={id} report={report}/></div>}
    {(!phone || (!active && valid)) && <p className="live-help">{help}</p>}
    {onSelect && <button type="button" className="live-primary" disabled={!stored || dirty || busy}
      onClick={() => stored && onSelect(stored)}>Вставить в слайд</button>}
  </div>
}
