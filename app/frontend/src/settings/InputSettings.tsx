import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { ChannelSelect, LanguageSelect, ReceiverSelect, SourceSelect, usesVia } from '../scripture/VoiceInputSettings'
import type { useVoice } from '../scripture/useVoice'
import { microphoneSource, openVoiceInput, usesDesktopDante } from '../scripture/voiceInput'
import type { Devices } from './devices'
import { Group, Pill, Row, Switch, labelId } from './ui'

type Voice = ReturnType<typeof useVoice>

function useTestMeter(voice: Voice) {
  const [level, meter] = useState<number>()
  const [active, start] = useState(false)
  const [error, report] = useState('')
  const stop = useRef<() => void>(() => {})
  useEffect(() => () => stop.current(), [])
  async function test(dante: boolean) {
    let closed = false
    let socket: WebSocket | undefined
    let context: AudioContext | undefined
    let stream: MediaStream | undefined
    let interval: number | undefined
    const timeout = window.setTimeout(() => stop.current(), 10000)
    stop.current = () => {
      if (closed) return
      closed = true
      window.clearTimeout(timeout)
      window.clearInterval(interval)
      socket?.close()
      stream?.getTracks().forEach(t => t.stop())
      void context?.close()
      meter(undefined)
      start(false)
    }
    start(true)
    report('')
    try {
      if (dante) {
        const address = new URL('/ws/voice', location.href)
        address.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
        address.searchParams.set('capture', 'meter')
        address.searchParams.set('channel', voice.channel)
        if (voice.input === 'efir') address.searchParams.set('endpoint', 'efir')
        socket = new WebSocket(address)
        socket.onmessage = message => {
          if (closed) return
          const event = JSON.parse(message.data)
          if (event.type === 'level') meter(event.dbfs)
          if (event.type === 'error') report(uiText(event.message))
        }
        socket.onerror = () => {
          if (!closed) report(uiText("Проверка Dante недоступна. Проверьте связь с сервером."))
        }
        socket.onclose = () => { if (!closed) stop.current() }
        return
      }
      context = new AudioContext()
      const system = voice.input === 'browser'
      const side = system ? voice.side : 'mix'
      stream = await openVoiceInput(navigator.mediaDevices, system ? voice.device : '', side)
      if (closed) { stream.getTracks().forEach(t => t.stop()); return }
      const analyser = context.createAnalyser()
      microphoneSource(context, stream, side).connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      interval = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        const power = samples.reduce((total, s) => total + s * s, 0) / samples.length
        meter(Math.round(10 * Math.log10(Math.max(1e-9, power))))
      }, 100)
    } catch {
      if (closed) return
      stop.current()
      report(uiText("Не удалось открыть вход. Проверьте устройство, канал и разрешение Windows."))
    }
  }
  return { test, level, active, error, stop: () => stop.current() }
}

const voiceState = { listening: uiText("Слушает"), starting: uiText("Подключение…"), stopping: uiText("Остановка…") } as Record<string, string>

export function InputSettings({ voice, devices, connected }: { voice: Voice; devices: Devices; connected: boolean }) {
  const [auto, detect] = useState<boolean>()
  const mic = useTestMeter(voice)
  useEffect(() => {
    let current = true
    void usesDesktopDante().then(value => { if (current) detect(value) }).catch(() => {
      if (current) detect(undefined)
    })
    return () => { current = false }
  }, [devices.inputs, connected])
  const system = voice.input === 'browser'
  const dante = !system && (voice.input !== 'auto' || auto)
  const locked = voice.phase !== 'idle' || mic.active || devices.busy
  const missing = system && voice.device && !devices.inputs.some(d => d.deviceId === voice.device)
  const level = mic.level ?? (voice.phase === 'listening' ? voice.level : null)
  const unknown = voice.input === 'auto' && auto == null
  const sourceDetail = unknown ? uiText("Ждём сведения о входе. Можно выбрать источник вручную") :
    locked && connected ? uiText("Сменить вход можно после проверки или остановки захвата") : undefined
  const speech = voice.phase === 'listening'

  return <Group title={uiText("Речь")} note={uiText("общий вход для песен и Писания")} label={uiText("Речь")} error={mic.error || undefined}>
    <Row name="speech.language" label={uiText("Язык речи")} hint={uiText("Для смены языка остановите микрофон. Английская модель устанавливается через app/asr/setup-english.ps1.")}>
      <LanguageSelect voice={voice} labelledBy={labelId('speech.language')}/>
    </Row>
    <Row id="speech.source" detail={sourceDetail}>
      <SourceSelect voice={voice} disabled={locked} labelledBy={labelId('speech.source')}/>
    </Row>
    {usesVia(voice) && <Row name="speech.receiver" label={uiText("Приёмник в Via")}>
      <ReceiverSelect voice={voice} disabled={locked} labelledBy={labelId('speech.receiver')}/>
    </Row>}
    {voice.input !== 'browser' && <Row name="speech.channel" label={uiText("Канал Dante")}>
      <ChannelSelect voice={voice} disabled={locked} labelledBy={labelId('speech.channel')}/>
    </Row>}
    {system && <>
      <Row id="audio.device" scope="speech">
        <select aria-labelledby={labelId('audio.device', 'speech')} disabled={locked} value={voice.device}
          title={devices.inputs.find(d => d.deviceId === voice.device)?.label}
          onChange={e => voice.selectDevice(e.target.value)}>
          <option value="">{uiText("По умолчанию в Windows")}</option>
          {missing && <option disabled value={voice.device}>{uiText("Вход скрыт или отключён")}</option>}
          {devices.inputs.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
        </select>
      </Row>
      <Row id="audio.channels" scope="speech">
        <select aria-labelledby={labelId('audio.channels', 'speech')} disabled={locked} value={voice.side}
          onChange={e => voice.selectSide(e.target.value)}>
          <option value="mix">{uiText("Моно · общий сигнал")}</option>
          <option value="left">{uiText("Стереопара · левый")}</option>
          <option value="right">{uiText("Стереопара · правый")}</option>
        </select>
      </Row>
    </>}
    {voice.autoStart !== undefined && <Row id="speech.autostart">
      <Switch labelledBy={labelId('speech.autostart')} checked={voice.autoStart}
        onChange={value => voice.selectAutoStart(value)}/>
    </Row>}
    <Row id="speech.level" detail={mic.active ? <span role="status">{uiText("Проверка · 10 с")}</span> : uiText("Речь: от −40 до −15 дБFS")}>
      <div className="pref-meter">
        <meter aria-labelledby={labelId('speech.level')} min={-90} max={0} low={-40} high={-15} optimum={-25}
          value={level ?? -90}/>
        <output>{level == null ? '—' : level + uiText(" дБFS")}</output>
      </div>
      {mic.active ? <button onClick={mic.stop}>{uiText("Остановить")}</button> :
        <button disabled={locked || unknown || !!missing || (!!dante && !connected)} onClick={() => void mic.test(!!dante)}>{uiText("Проверить")}</button>}
    </Row>
    <Row id="speech.users">
      <div className="pref-pills">
        <Pill tone={speech ? 'ok' : 'off'}>{uiText("Песни и Писание · ")}{voiceState[voice.phase] ?? uiText("Выключен")}</Pill>
      </div>
    </Row>
  </Group>
}
