import { uiText } from '../i18n.ts'
import { Camera, Globe, Plus, Radio, Smartphone, Trash2 } from 'lucide-react'
import { approve, disconnect, type Kind, type Source } from '../transport/liveInputs'
import { InputInvitation } from './InputInvitation'
import { InputPicture } from './InputPicture'
import { blank, useInputEditor } from './useInputEditor'
import './inputs.css'

const choices = [
  ['phone', uiText("Телефон по QR"), Smartphone], ['ndi', 'NDI', Radio],
  ['windows', uiText("Камера Windows"), Camera], ['web', uiText("Веб-страница"), Globe],
] as const

/** Создание источника в окне вставки на слайд. Страница настроек использует VideoEditor. */
export function Inputs({ initial, onSelect }: { initial?: Kind; onSelect?: (source: Source) => void }) {
  const editor = useInputEditor({ initial, listed: false })
  const { draft, set, change, cards, refreshCards, devices, senders, error, fail, busy, signal, report,
    received, mark, stored, phase, active, dirty, web, phone, defaultName, valid, help, inputs,
    connections, phases } = editor
  const { id, kind, address, ip } = draft
  const newSource = () => blank(editor.missing ? 'phone' : kind)
  return <div className="live-inputs">
    <div className="live-picker">
      <select aria-label={uiText("Сохранённые источники")} value={stored ? id : ''} disabled={busy}
        onChange={e => change(editor.sources.find(item => item.id === e.target.value) ?? newSource())}>
        {!stored && <option value="">{uiText("Новый источник")}</option>}
        {inputs.map(item => <option key={item.id} value={item.id}>
          {item.name}{connections.has(item.id) ? (phases.get(item.id)?.url ? uiText(" · ожидание") : uiText(" · подключён")) : ''}
        </option>)}
      </select>
      <button type="button" disabled={busy} onClick={() => change(newSource())}><Plus size={16}/>{uiText("Добавить")}</button>
      {stored && <button type="button" className="live-remove" aria-label={uiText("Удалить источник")}
        title={uiText("Удалить источник")} disabled={active || busy}
        onClick={() => editor.remove(() => change(inputs.find(item => item.id !== id) ?? newSource()))}>
        <Trash2 size={16}/></button>}
    </div>
    <div className="input-types">{choices.filter(([code]) =>
      (editor.available(code) || stored?.kind === code) && (!initial || (initial === 'web') === (code === 'web'))).map(([code, label, Icon]) =>
      <div className="input-type" key={code}>
        <button type="button" aria-pressed={kind === code}
          disabled={!editor.available(code) || busy || active || !!stored && (code === 'web') !== (stored.kind === 'web')}
          onClick={() => {
            if (kind !== code) change({ ...blank(code), id, name:draft.name })
          }}><Icon size={16}/>{label}</button>
      </div>)}
    </div>
    {editor.missing && <p role="status">{uiText("Компонент не установлен")}</p>}
    <label>{uiText("Название")}<input placeholder={phone ? uiText("Автоматически — ") + defaultName : web ? uiText("Например, часы") : uiText("Например, камера у сцены")} value={draft.name}
      maxLength={80} disabled={active} onChange={e => set({...draft,name:e.target.value})}/></label>
    {phone && !active && <details key={id} className="live-network">
      <summary>{!cards ? uiText("Поиск сети…") : !cards.length ? uiText("Сеть недоступна") :
        cards[0] === ip ? uiText("Сеть выбрана автоматически") : uiText("Сеть выбрана вручную")}</summary>
      <label>{uiText("Адрес этого ПК")}<select disabled={!cards?.length} value={ip} onChange={e => set({...draft,ip:e.target.value})}>
        {cards?.map(card => <option key={card}>{card}</option>)}
      </select></label>
      {!!cards?.length && <button type="button" onClick={refreshCards}>{uiText("Обновить адреса")}</button>}
    </details>}
    {phone && !active && cards && !cards.includes(ip) && <div className="live-control">
      <span role="status">{cards.length ? uiText("Выберите доступный адрес этого ПК.") :
        uiText("Подключите ПК к сети по кабелю или Wi-Fi и обновите адреса.")}</span>
      <button type="button" onClick={refreshCards}>{uiText("Обновить адреса")}</button>
    </div>}
    {kind === 'ndi' && <label>{uiText("Дополнительный IP")}<input placeholder={uiText("Автопоиск в сети")} disabled={active || busy}
      value={ip} onChange={e => set({...draft,ip:e.target.value})}/></label>}
    {!phone && !web && <div className="live-picker">
      <select aria-label={uiText("Устройство")} disabled={active || busy} value={address}
        onChange={e => set({...draft,address:e.target.value})}>
        <option value="">{kind === 'windows' ? uiText("Камера по умолчанию") : uiText("Выберите источник NDI")}</option>
        {address && !senders.includes(address) && !devices.some(d => d.deviceId === address) &&
          <option value={address}>{kind === 'windows' ? uiText("Сохранённая камера") : address}</option>}
        {kind === 'windows' ? devices.map((d,i) => <option key={d.deviceId} value={d.deviceId}>{d.label || uiText("Камера ") + (i+1)}</option>)
          : senders.map(name => <option key={name}>{name}</option>)}
      </select>
      <button type="button" onClick={() => void editor.scan()} disabled={editor.missing || active || busy}>
        {busy ? uiText("Поиск…") : kind === 'windows' ? uiText("Найти камеры") : uiText("Найти NDI")}
      </button>
    </div>}
    {web && <><label>{uiText("Страница")}<select value={address === 'efir:clock' ? 'clock' : 'url'}
        disabled={active} onChange={e => set({...draft,address:e.target.value === 'clock' ? 'efir:clock' : ''})}>
        <option value="clock">{uiText("Часы и дата · без сети")}</option><option value="url">{uiText("Адрес HTTPS")}</option>
      </select></label>
      {address !== 'efir:clock' && <label>{uiText('Адрес', 'web')}<input value={address} disabled={active} placeholder="https://…"
        onChange={e => set({...draft,address:e.target.value})}/></label>}
    </>}
    <div className="live-control" ref={editor.controls}>
      {active ? <button type="button" onClick={() => { disconnect(id); report(false); mark(false) }}>{uiText("Отключить")}</button> :
        <button className="live-primary" type="button" disabled={busy || !valid} onClick={() => editor.save(true)}>
          {phone ? uiText("Создать QR") : web ? uiText("Открыть страницу") : uiText("Подключить")}</button>}
      {!active && dirty && <button type="button" disabled={busy || !valid} onClick={() => editor.save(false)}>{uiText("Сохранить")}</button>}
      {phase?.pending && <button className="live-primary" type="button" onClick={() => approve(id)}>{uiText("Разрешить подключение")}</button>}
      {(!phone || phase) && <span role="status" data-ready={signal && active}>{signal && active ? uiText("Есть изображение") : received && active ? uiText("Нет сигнала") : phase?.status ?? uiText("Отключён")}</span>}
      {phase?.transport && <span className="live-help">{phase.transport}</span>}
    </div>
    {error && <p role="alert">{error}</p>}
    {phase?.url ? <InputInvitation key={phase.url} ref={editor.invitation} url={phase.url}
      certificate={phase.certificate} fail={fail}/> :
      active && <div className="live-sample"><InputPicture key={id} source={id} report={report}/></div>}
    {(!phone || (!active && valid)) && <p className="live-help">{help}</p>}
    {onSelect && <button type="button" className="live-primary" disabled={!stored || dirty || busy}
      onClick={() => stored && onSelect(stored)}>{uiText("Вставить в слайд")}</button>}
  </div>
}
