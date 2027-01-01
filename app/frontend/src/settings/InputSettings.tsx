import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { ChannelSelect, LanguageSelect, ReceiverSelect, SourceSelect, usesVia } from '../scripture/VoiceInputSettings'
import type { useVoice } from '../scripture/useVoice'
import { microphoneSource, openVoiceInput, usesDesktopDante } from '../scripture/voiceInput'
import { translationControl } from '../transport/translation'
import type { TranslationFeed } from '../translation/useTranslation'
import type { Devices } from './devices'
import { Group, Pill, Row, Switch, labelId } from './ui'

type Voice = ReturnType<typeof useVoice>

function useTestMeter(voice: Voice) {
  const [level, meter] = useState<number>()
  const [active, start] = useState(false)
  const [error, report] = useState('')
  const stop = useRef<() => void>(() => {})
  useEffect(() => () => stop.current(), [])
  async function test() {
    let closed = false
    let context: AudioContext | undefined
    let stream: MediaStream | undefined
    let interval: number | undefined
    const timeout = window.setTimeout(() => stop.current(), 10000)
    stop.current = () => {
      if (closed) return
      closed = true
      window.clearTimeout(timeout)
      window.clearInterval(interval)
      stream?.getTracks().forEach(t => t.stop())
      void context?.close()
      meter(undefined)
      start(false)
    }
    start(true)
    report('')
    try {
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

export function InputSettings({ voice, devices, feed }: { voice: Voice; devices: Devices; feed: TranslationFeed }) {
  const { snapshot, connected, accept } = feed
  const [auto, detect] = useState<boolean>()
  const [error, report] = useState('')
  const [waiting, wait] = useState(false)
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
  const locked = !connected || !!snapshot?.run_id || !!snapshot?.probing || snapshot?.named != null ||
    voice.phase !== 'idle' || waiting || mic.active || devices.busy
  const disabled = locked || voice.phase !== 'idle'
  const missing = system && voice.device && !devices.inputs.some(d => d.deviceId === voice.device)
  const level = mic.level ?? (voice.phase === 'listening' ? voice.level : null) ?? (dante && connected ? snapshot?.level : null)
  const unknown = voice.input === 'auto' && auto == null
  const testing = mic.active || !!snapshot?.probing
  const failure = error || mic.error || (dante ? snapshot?.input_error : '')

  async function probe() {
    if (locked || unknown) return
    report('')
    if (!dante) return mic.test()
    if (!connected || !snapshot) return
    wait(true)
    try {
      accept(await translationControl(snapshot.epoch, {
        action: 'probe', named: voice.input === 'efir', channel: Number(voice.channel),
      }))
    } catch { report(uiText("Проверка Dante недоступна. Проверьте связь с сервером.")) }
    finally { wait(false) }
  }

  const sourceDetail = unknown ? uiText("Ждём сведения о входе. Можно выбрать источник вручную") :
    locked && connected ? uiText("Сменить вход можно после проверки или остановки захвата") : undefined
  const speech = voice.phase === 'listening'
  const translation = !connected ? uiText("Нет связи") : snapshot?.phase === 'running' ? uiText("Переводит") :
    snapshot?.phase === 'waiting' ? uiText("Ждёт слушателей") : snapshot?.run_id ? uiText("Подключение…") :
    system ? uiText("Нужен Dante Via") : uiText("Выключен")

  return <Group title={uiText("Речь")} note={uiText("общий вход для песен, Писания и перевода")} label={uiText("Речь")} error={failure || undefined}>
    <Row name="speech.language" label={uiText("Язык речи")} hint={uiText("Для смены языка остановите микрофон. Английская модель устанавливается через app/asr/setup-english.ps1.")}>
      <LanguageSelect voice={voice} labelledBy={labelId('speech.language')}/>
    </Row>
    <Row id="speech.source" detail={sourceDetail}>
      <SourceSelect voice={voice} disabled={disabled} labelledBy={labelId('speech.source')}/>
    </Row>
    {usesVia(voice) && <Row name="speech.receiver" label={uiText("Приёмник в Via")}>
      <ReceiverSelect voice={voice} disabled={disabled} labelledBy={labelId('speech.receiver')}/>
    </Row>}
    {voice.input !== 'browser' && <Row name="speech.channel" label={uiText("Канал Dante")}>
      <ChannelSelect voice={voice} disabled={disabled} labelledBy={labelId('speech.channel')}/>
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
    <Row id="speech.level" detail={testing ? <span role="status">{uiText("Проверка · 10 с")}</span> : uiText("Речь: от −40 до −15 дБFS")}>
      <div className="pref-meter">
        <meter aria-labelledby={labelId('speech.level')} min={-90} max={0} low={-40} high={-15} optimum={-25}
          value={level ?? -90}/>
        <output>{level == null ? '—' : level + uiText(" дБFS")}</output>
      </div>
      {mic.active ? <button onClick={mic.stop}>{uiText("Остановить")}</button> :
        <button disabled={locked || unknown || !!missing || (!!dante && !connected)} onClick={probe}>{uiText("Проверить")}</button>}
    </Row>
    <Row id="speech.users">
      <div className="pref-pills">
        <Pill tone={speech ? 'ok' : 'off'}>{uiText("Песни и Писание · ")}{voiceState[voice.phase] ?? uiText("Выключен")}</Pill>
        <Pill tone={snapshot?.phase === 'running' ? 'ok' : system && connected ? 'warn' : 'off'}>{uiText("Перевод · ")}{translation}</Pill>
      </div>
    </Row>
  </Group>
}
