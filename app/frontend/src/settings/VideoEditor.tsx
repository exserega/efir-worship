import { useState } from 'react'
import { RefreshCw, Trash2 } from 'lucide-react'
import { InputInvitation } from '../live/InputInvitation'
import { InputPicture } from '../live/InputPicture'
import { blank, useInputEditor } from '../live/useInputEditor'
import { approve, disconnect, type Kind, type Source } from '../transport/liveInputs'
import { Group, IconButton, Pill, Row, Segmented, labelId } from './ui'
import '../live/inputs.css'

export const kindNames: Record<Kind, string> = {
  phone: 'Телефон по QR', ndi: 'NDI', windows: 'Камера Windows', web: 'Веб-страница',
}
const kinds = [['phone', 'Телефон'], ['ndi', 'NDI'], ['windows', 'Камера'], ['web', 'Веб']] as const

/** Редактор выбранного источника на странице «Видеоввод». */
export function VideoEditor({ selected, onSaved }: { selected: string | null; onSaved: (source: Source) => void }) {
  const editor = useInputEditor({ selected, listed: true, onSaved })
  const { draft, set, change, cards, refreshCards, devices, senders, error, fail, busy, signal, report,
    received, mark, stored, phase, active, dirty, web, phone, defaultName, valid, help } = editor
  const { id, kind, address, ip } = draft
  const [choosing, choose] = useState(false)
  const network = !cards ? 'Поиск сети…' : !cards.length ? 'Сеть недоступна · подключите ПК по кабелю или Wi-Fi' :
    !cards.includes(ip) ? 'Выберите доступный адрес этого ПК' :
    cards[0] === ip ? 'Сеть выбрана автоматически' : 'Сеть выбрана вручную'
  const picking = choosing || (!!cards?.length && !cards.includes(ip))
  const state = signal && active ? 'Есть изображение' : received && active ? 'Нет сигнала' : phase?.status ?? 'Отключён'

  const footer = <>
    {stored && <IconButton label="Удалить источник" disabled={active || busy} onClick={() => editor.remove()}>
      <Trash2 size={16} aria-hidden="true"/>
    </IconButton>}
    <span/>
    {!active && dirty && <button type="button" disabled={busy || !valid} onClick={() => editor.save(false)}>Сохранить</button>}
    {active ? <button type="button" onClick={() => { disconnect(id); report(false); mark(false) }}>Отключить</button> :
      !phase?.pending && <button className="pref-primary" type="button" disabled={busy || !valid} onClick={() => editor.save(true)}>
        {phone ? 'Создать QR' : web ? 'Открыть страницу' : 'Подключить'}</button>}
    {phase?.pending && <button className="pref-primary" type="button" onClick={() => approve(id)}>Разрешить подключение</button>}
  </>

  return <>
    <Group title={stored?.name || 'Новый источник'} label="Параметры источника" error={error || undefined} footer={footer}>
      <Row name="video.kind" label="Тип" hint={help}>
        <Segmented labelledBy={labelId('video.kind')} value={kind} onChange={code => change({ ...blank(code), id, name: draft.name })}
          options={kinds.map(([code, label]) => ({ value: code, label, title: kindNames[code],
            disabled: busy || active || (!!stored && (code === 'web') !== (stored.kind === 'web')) }))}/>
      </Row>
      <Row name="video.name" label="Название">
        <input aria-labelledby={labelId('video.name')} maxLength={80} disabled={active} value={draft.name}
          placeholder={phone ? 'Автоматически — ' + defaultName : web ? 'Например, часы' : 'Например, камера у сцены'}
          onChange={e => set({ ...draft, name: e.target.value })}/>
      </Row>
      {phone && !active && <Row name="video.network" label="Адрес этого ПК" detail={network}
        warn={!!cards && (!cards.length || !cards.includes(ip))}>
        {picking ? <>
          <select aria-labelledby={labelId('video.network')} value={ip} onChange={e => set({ ...draft, ip: e.target.value })}>
            {!cards?.includes(ip) && <option value={ip} disabled>Выберите адрес</option>}
            {cards?.map(card => <option key={card}>{card}</option>)}
          </select>
          <IconButton label="Обновить адреса" onClick={refreshCards}><RefreshCw size={15} aria-hidden="true"/></IconButton>
        </> : cards?.length ? <>
          <span className="pref-code">{ip}</span>
          <button type="button" onClick={() => choose(true)}>Изменить</button>
        </> : cards && <button type="button" onClick={refreshCards}>Обновить адреса</button>}
      </Row>}
      {kind === 'ndi' && <Row name="video.ip" label="Дополнительный IP" detail="Для отправителя в другой подсети">
        <input aria-labelledby={labelId('video.ip')} placeholder="Автопоиск в сети" disabled={active || busy}
          value={ip} onChange={e => set({ ...draft, ip: e.target.value })}/>
      </Row>}
      {!phone && !web && <Row name="video.device" label={kind === 'windows' ? 'Камера' : 'Источник NDI'}>
        <select aria-labelledby={labelId('video.device')} disabled={active || busy} value={address}
          onChange={e => set({ ...draft, address: e.target.value })}>
          <option value="">{kind === 'windows' ? 'Камера по умолчанию' : 'Выберите источник NDI'}</option>
          {address && !senders.includes(address) && !devices.some(d => d.deviceId === address) &&
            <option value={address}>{kind === 'windows' ? 'Сохранённая камера' : address}</option>}
          {kind === 'windows' ? devices.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || 'Камера ' + (i + 1)}</option>)
            : senders.map(name => <option key={name}>{name}</option>)}
        </select>
        <button type="button" onClick={() => void editor.scan()} disabled={active || busy}>
          {busy ? 'Поиск…' : kind === 'windows' ? 'Найти камеры' : 'Найти NDI'}
        </button>
      </Row>}
      {web && <Row name="video.page" label="Страница">
        <select aria-labelledby={labelId('video.page')} value={address === 'efir:clock' ? 'clock' : 'url'} disabled={active}
          onChange={e => set({ ...draft, address: e.target.value === 'clock' ? 'efir:clock' : '' })}>
          <option value="clock">Часы и дата · без сети</option><option value="url">Адрес HTTPS</option>
        </select>
      </Row>}
      {web && address !== 'efir:clock' && <Row name="video.address" label="Адрес">
        <input aria-labelledby={labelId('video.address')} value={address} disabled={active} placeholder="https://…"
          onChange={e => set({ ...draft, address: e.target.value })}/>
      </Row>}
      {(!phone || phase) && <Row name="video.state" label="Состояние" detail={phase?.transport}>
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
