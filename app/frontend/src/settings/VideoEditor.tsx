import { uiText } from '../i18n.ts'
import { useState } from 'react'
import { RefreshCw, Trash2 } from 'lucide-react'
import { InputInvitation } from '../live/InputInvitation'
import { InputPicture } from '../live/InputPicture'
import { blank, useInputEditor } from '../live/useInputEditor'
import { approve, disconnect, type Kind, type Source } from '../transport/liveInputs'
import { Group, IconButton, Pill, Row, Segmented, labelId } from './ui'
import '../live/inputs.css'

export const kindNames: Record<Kind, string> = {
  phone: uiText("Телефон по QR"), ndi: 'NDI', windows: uiText("Камера Windows"), web: uiText("Веб-страница"),
}
const kinds = [['phone', uiText("Телефон")], ['ndi', 'NDI'], ['windows', uiText("Камера")], ['web', uiText("Веб")]] as const

/** Редактор выбранного источника на странице «Видеоввод». */
export function VideoEditor({ selected, onSaved }: { selected: string | null; onSaved: (source: Source) => void }) {
  const editor = useInputEditor({ selected, listed: true, onSaved })
  const { draft, set, change, cards, refreshCards, devices, senders, error, fail, busy, signal, report,
    received, mark, stored, phase, active, dirty, web, phone, defaultName, valid, help } = editor
  const { id, kind, address, ip } = draft
  const [choosing, choose] = useState(false)
  const network = !cards ? uiText("Поиск сети…") : !cards.length ? uiText("Сеть недоступна · подключите ПК по кабелю или Wi-Fi") :
    !cards.includes(ip) ? uiText("Выберите доступный адрес этого ПК") :
    cards[0] === ip ? uiText("Сеть выбрана автоматически") : uiText("Сеть выбрана вручную")
  const picking = choosing || (!!cards?.length && !cards.includes(ip))
  const state = signal && active ? uiText("Есть изображение") : received && active ? uiText("Нет сигнала") : phase?.status ?? uiText("Отключён")

  const footer = <>
    {stored && <IconButton label={uiText("Удалить источник")} disabled={active || busy} onClick={() => editor.remove()}>
      <Trash2 size={16} aria-hidden="true"/>
    </IconButton>}
    <span/>
    {!active && dirty && <button type="button" disabled={busy || !valid} onClick={() => editor.save(false)}>{uiText("Сохранить")}</button>}
    {active ? <button type="button" onClick={() => { disconnect(id); report(false); mark(false) }}>{uiText("Отключить")}</button> :
      !phase?.pending && <button className="pref-primary" type="button" disabled={busy || !valid} onClick={() => editor.save(true)}>
        {phone ? uiText("Создать QR") : web ? uiText("Открыть страницу") : uiText("Подключить")}</button>}
    {phase?.pending && <button className="pref-primary" type="button" onClick={() => approve(id)}>{uiText("Разрешить подключение")}</button>}
  </>

  return <>
    <Group title={stored?.name || uiText("Новый источник")} label={uiText("Параметры источника")} error={error || undefined} footer={footer}>
      <Row name="video.kind" label={uiText("Тип")} hint={help} detail={editor.missing ? uiText("Компонент не установлен") : undefined}>
        <Segmented labelledBy={labelId('video.kind')} value={kind} onChange={code => change({ ...blank(code), id, name: draft.name })}
          options={kinds.filter(([code]) => editor.available(code) || stored?.kind === code).map(([code, label]) => ({ value: code, label, title: kindNames[code],
            disabled: !editor.available(code) || busy || active || (!!stored && (code === 'web') !== (stored.kind === 'web')) }))}/>
      </Row>
      <Row name="video.name" label={uiText("Название")}>
        <input aria-labelledby={labelId('video.name')} maxLength={80} disabled={active} value={draft.name}
          placeholder={phone ? uiText("Автоматически — ") + defaultName : web ? uiText("Например, часы") : uiText("Например, камера у сцены")}
          onChange={e => set({ ...draft, name: e.target.value })}/>
      </Row>
      {phone && !active && <Row name="video.network" label={uiText("Адрес этого ПК")} detail={network}
        warn={!!cards && (!cards.length || !cards.includes(ip))}>
        {picking ? <>
          <select aria-labelledby={labelId('video.network')} value={ip} onChange={e => set({ ...draft, ip: e.target.value })}>
            {!cards?.includes(ip) && <option value={ip} disabled>{uiText("Выберите адрес")}</option>}
            {cards?.map(card => <option key={card}>{card}</option>)}
          </select>
          <IconButton label={uiText("Обновить адреса")} onClick={refreshCards}><RefreshCw size={15} aria-hidden="true"/></IconButton>
        </> : cards?.length ? <>
          <span className="pref-code">{ip}</span>
          <button type="button" onClick={() => choose(true)}>{uiText("Изменить")}</button>
        </> : cards && <button type="button" onClick={refreshCards}>{uiText("Обновить адреса")}</button>}
      </Row>}
      {kind === 'ndi' && <Row name="video.ip" label={uiText("Дополнительный IP")} detail={uiText("Для отправителя в другой подсети")}>
        <input aria-labelledby={labelId('video.ip')} placeholder={uiText("Автопоиск в сети")} disabled={active || busy}
          value={ip} onChange={e => set({ ...draft, ip: e.target.value })}/>
      </Row>}
      {!phone && !web && <Row name="video.device" label={kind === 'windows' ? uiText("Камера") : uiText("Источник NDI")}>
        <select aria-labelledby={labelId('video.device')} disabled={active || busy} value={address}
          onChange={e => set({ ...draft, address: e.target.value })}>
          <option value="">{kind === 'windows' ? uiText("Камера по умолчанию") : uiText("Выберите источник NDI")}</option>
          {address && !senders.includes(address) && !devices.some(d => d.deviceId === address) &&
            <option value={address}>{kind === 'windows' ? uiText("Сохранённая камера") : address}</option>}
          {kind === 'windows' ? devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || uiText("Камера ") + (i + 1)}</option>)
            : senders.map(name => <option key={name}>{name}</option>)}
        </select>
        <button type="button" onClick={() => void editor.scan()} disabled={editor.missing || active || busy}>
          {busy ? uiText("Поиск…") : kind === 'windows' ? uiText("Найти камеры") : uiText("Найти NDI")}
        </button>
      </Row>}
      {web && <Row name="video.page" label={uiText("Страница")}>
        <select aria-labelledby={labelId('video.page')} value={address === 'efir:clock' ? 'clock' : 'url'} disabled={active}
          onChange={e => set({ ...draft, address: e.target.value === 'clock' ? 'efir:clock' : '' })}>
          <option value="clock">{uiText("Часы и дата · без сети")}</option><option value="url">{uiText("Адрес HTTPS")}</option>
        </select>
      </Row>}
      {web && address !== 'efir:clock' && <Row name="video.address" label={uiText('Адрес', 'web')}>
        <input aria-labelledby={labelId('video.address')} value={address} disabled={active} placeholder="https://…"
          onChange={e => set({ ...draft, address: e.target.value })}/>
      </Row>}
      {(!phone || phase) && <Row name="video.state" label={uiText("Состояние")} detail={phase?.transport}>
        <span role="status"><Pill tone={signal && active ? 'ok' : received && active ? 'warn' : 'off'}>{state}</Pill></span>
      </Row>}
    </Group>
    {phase?.url ? <div className="pref-card pref-media">
      <InputInvitation key={phase.url} ref={editor.invitation} url={phase.url} certificate={phase.certificate} fail={fail}/>
    </div> : active && <div className="pref-card pref-media">
      <div className="live-sample"><InputPicture key={id} source={id} report={report}/></div>
    </div>}
  </>
}
