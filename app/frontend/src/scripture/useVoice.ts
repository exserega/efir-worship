import { language as interfaceLanguage, serverText, uiText } from '../i18n.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ScriptureText, Verse } from '../protocol'
import { microphoneSource, openVoiceInput, usesDesktopDante } from './voiceInput'
import { useAudioChoice } from './useAudioChoice'
import { useSilence } from './useSilence'
import captureURL from './pcm-worklet.js?url&no-inline'

export type VoiceMode = 'auto' | 'scripture' | 'songs'
export type Lyrics = { text: string; final: boolean; time: number; context: string }
type Phase = 'idle' | 'starting' | 'listening' | 'stopping'
export type Evidence = 'exact' | 'context' | 'single' | 'similar_name' | 'quote' | 'similar_quote' | 'semantic'
type QuoteStats = { matched: number; total: number; consecutive: number; exact: boolean }
export type VoiceMatch = {
  reference: string
  verses: Verse[]
  evidence: Evidence
  intent: string
  quote_stats?: Record<string, QuoteStats>
}
type VoiceEvent =
  | { type: 'lyrics'; context: string; text: string; final: boolean }
  | { type: 'startup'; stage: 'weights' | 'warmup' }
  | { type: 'ready'; translations: string[] }
  | { type: 'ack' }
  | { type: 'level'; dbfs:number }
  | { type: 'error'; message: string }
  | { type: 'transcript'; text: string; command?: boolean; context?: string }
  | { type: 'suggestions'; matches: VoiceMatch[]; context?: string | null; notice?: string | null }

type Session = {
  input: string
  channel: string
  audio?: AudioContext
  mic?: MediaStream
  node?: AudioWorkletNode
  source?: AudioNode
  socket?: WebSocket
  timer?: number
  stopping?: boolean
  sentContext?: string
}

function stopCapture(session: Session) {
  session.source?.disconnect()
  session.node?.disconnect()
  session.node?.port.close()
  session.mic?.getTracks().forEach((track) => {
    track.onended = null
    track.stop()
  })
  if (session.audio && session.audio.state !== 'closed') void session.audio.close().catch(() => {})
}

type VoiceSettings = {
  active: string
  activeTranslation?: string
  activeText?: string
  translation: string
  context: string
}

function sendSettings(session: Session, settings: VoiceSettings) {
  if (session.sentContext === settings.context || session.socket?.readyState !== WebSocket.OPEN) return
  session.socket.send(JSON.stringify({ ...settings, type: 'settings', translation: settings.translation || null }))
  session.sentContext = settings.context
}

const emptyMatches: VoiceMatch[] = []

// Until the operator picks a spoken language, listen in the language of the interface.
function savedLanguage(): string {
  const saved = localStorage.getItem('efir-speech-language')
  return saved === 'en' || saved === 'ru' ? saved : interfaceLanguage
}

export function useVoice(shown: ScriptureText | null | undefined, destination: string, mode: VoiceMode = 'scripture') {
  const current = useRef<Session | null>(null)
  const [language, setLanguage] = useState(savedLanguage)
  const [phase, setPhase] = useState<Phase>('idle')
  const [lyrics, setLyrics] = useState<Lyrics>()
  const [startup, setStartup] = useState('')
  const [suggestion, setSuggestion] = useState<{ matches: VoiceMatch[]; notice?: string | null; context: string }>()
  const [transcript, setTranscript] = useState<string[]>([])
  const [isCommand, setCommand] = useState(false)
  const [source, setSource] = useState('')
  const choice = useAudioChoice()
  const input = current.current?.input ?? choice.input
  const channel = current.current?.channel ?? choice.channel
  const [level, setLevel] = useState<number | null>(null)
  // Проповедник делает паузы, поэтому пустой вход отмечаем не сразу.
  const silent = useSilence(phase === 'listening', level, 20000)
  const [error, setError] = useState('')
  const [translations, setTranslations] = useState<string[]>([])
  const [translation, setTranslation] = useState('')
  const [active, suffix] = shown?.reference.split(' · ') ?? ['']
  const activeTranslation = shown?.translation ?? suffix
  const activeText = shown?.text
  const config = useMemo(() => ({
    active, activeTranslation, activeText, translation, mode, context: crypto.randomUUID(),
  }), [active, activeTranslation, activeText, translation, destination, mode])
  const settings = useRef(config)
  settings.current = config
  const visible = suggestion?.context === config.context ? suggestion : undefined
  const matches = visible?.matches ?? emptyMatches

  useEffect(() => {
    const session = current.current
    if (phase === 'listening' && session) sendSettings(session, config)
  }, [config, phase])

  useEffect(() => {
    setTranscript([])
    setSuggestion(undefined)
    setLyrics(undefined)
    setCommand(false)
  }, [mode])

  function release(session: Session) {
    if (current.current !== session) return
    current.current = null
    stopCapture(session)
    clearTimeout(session.timer)
    session.socket?.close()
  }

  useEffect(() => () => {
    const session = current.current
    if (session) release(session)
  }, [])

  async function start() {
    if (current.current) return
    const session: Session = { input, channel }
    current.current = session
    setLyrics(undefined)
    setPhase('starting')
    setStartup(uiText("Подключаем звуковой вход"))
    setSuggestion(undefined)
    setLevel(null)
    setSource('')
    setTranscript([])
    setCommand(false)
    setError('')

    function fail(message: string) {
      if (current.current !== session) return
      release(session)
      setError(message)
      setPhase('idle')
    }

    try {
      const native = input === 'auto' ? await usesDesktopDante() : input !== 'browser'
      session.input = native ? (input === 'efir' ? 'efir' : 'python') : 'browser'
      if (native && input === 'efir') {
        const available = await fetch('/api/voice/input', {cache:'no-store'}).then(r => r.json())
        if (!available.named || available.capture !== 'dante') throw new Error(uiText("Вход Efir.Audio или устройство Dante Via Receive недоступны."))
      }
      setSource(native ? (input === 'efir' ? 'Efir.Audio' : 'Python') + ' · Dante Via Receive · ' + (channel === '1' ? uiText("правый") : uiText("левый")) : uiText("Микрофон Windows"))
      if (current.current !== session) return
      if (!native) {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error(uiText("Откройте «Эфир» по локальному адресу в Edge или Chrome."))
        const audio = new AudioContext({ sampleRate: 16000 })
        session.audio = audio
        if (audio.sampleRate !== 16000 || !audio.audioWorklet) throw new Error(uiText("Браузер не поддерживает захват для распознавания. Попробуйте Edge или Chrome."))
        const side = input === 'browser' ? choice.side : 'mix'
        const mic = await openVoiceInput(navigator.mediaDevices, input === 'browser' ? choice.device : '', side)
        if (current.current !== session) {
          mic.getTracks().forEach((track) => track.stop())
          return
        }
        session.mic = mic
        mic.getTracks().forEach((track) => { track.onended = () => fail(uiText("Микрофон отключился.")) })
        // WebView2 может ждать разрешения на захват до запуска AudioContext.
        await audio.resume()
        if (current.current !== session) return
        await audio.audioWorklet.addModule(captureURL)
        if (current.current !== session) return
        const node = new AudioWorkletNode(audio, 'efir-voice-capture', { channelCount: 1, channelCountMode: 'explicit' })
        session.node = node
        session.source = microphoneSource(audio, mic, side)
        setSource(mic.getAudioTracks()[0]?.label || uiText("Микрофон Windows"))
      }
      const address = new URL('/ws/voice', location.href)
      address.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:'
      if (native) {
        address.searchParams.set('capture', 'dante')
        address.searchParams.set('channel',channel)
        if (input === 'efir') address.searchParams.set('endpoint','efir')
      }
      if (language === 'en') address.searchParams.set('language', 'en')
      address.searchParams.set('transcript', '1')
      address.searchParams.set('mode', settings.current.mode)
      const socket = new WebSocket(address)
      session.socket = socket
      setStartup(uiText("Запускаем процесс распознавания"))
      session.timer = window.setTimeout(() => fail(uiText("Нет ответа от распознавания. Проверьте нагрузку и повторите запуск.")), 105000)

      const { node, audio } = session
      if (node) {
        node.port.onmessage = ({ data }) => {
          if (session.stopping || current.current !== session || socket.readyState !== WebSocket.OPEN) return
          if (data === 'overflow') fail(uiText("Распознавание не успевает за звуком. Запустите микрофон снова."))
          else socket.send(data as ArrayBuffer)
        }
        node.onprocessorerror = () => fail(uiText("Захват звука прервался. Запустите микрофон снова."))
      }
      socket.onmessage = ({ data }) => {
        if (current.current !== session) return
        const event = JSON.parse(data) as VoiceEvent
        if (event.type === 'startup') {
          setStartup({ weights: uiText("Загружаем модель речи"), warmup: uiText("Проверяем обработку звука") }[event.stage])
        } else if (event.type === 'ready' && !session.stopping) {
          clearTimeout(session.timer)
          setTranslations(event.translations)
          const selected = event.translations.includes(settings.current.translation)
            ? settings.current.translation : ''
          setTranslation(selected)
          sendSettings(session, { ...settings.current, translation: selected })
          if (node && audio) {
            session.source?.connect(node)
            node.connect(audio.destination)
          }
          setPhase('listening')
        } else if (event.type === 'level') {
          setLevel(event.dbfs)
        } else if (event.type === 'ack') {
          if (!session.stopping) node?.port.postMessage('ack')
        } else if (event.type === 'lyrics') {
          if (!session.stopping && event.context === settings.current.context)
            setLyrics({ text:event.text, final:event.final, context:event.context, time:performance.now() })
        } else if (event.type === 'suggestions') {
          const context = settings.current.context
          if (event.context !== undefined && event.context !== context) return
          setSuggestion({ matches: event.matches, notice: event.notice, context })
        } else if (event.type === 'transcript') {
          if (event.context && event.context !== settings.current.context) return
          setCommand(Boolean(event.command))
          setTranscript((recent) => [...recent.slice(-5), event.text])
        } else if (event.type === 'error') {
          fail(serverText(event.message))
        }
      }
      socket.onerror = () => fail(uiText("Связь с распознаванием прервалась."))
      socket.onclose = () => {
        if (current.current !== session) return
        if (session.stopping) {
          release(session)
          setPhase('idle')
        } else fail(uiText("Связь с распознаванием закрылась."))
      }
    } catch (failure) {
      if (failure instanceof DOMException && failure.name === 'NotAllowedError') {
        fail(choice.autoStart === undefined
          ? uiText("Разрешите доступ к микрофону для «Эфира».")
          : uiText("Проверьте «Эфир → Доступ к микрофону» и разрешение в Windows. Затем нажмите «Включить»."))
      } else if (failure instanceof DOMException && failure.name === 'OverconstrainedError') {
        fail(uiText("Проверьте выбранное устройство и канал в настройках аудиовхода."))
      } else if (failure instanceof DOMException && failure.name === 'NotFoundError') {
        fail(uiText("В системе не найден микрофон."))
      } else fail(failure instanceof Error ? failure.message : uiText("Не удалось открыть микрофон."))
    }
  }

  function stop() {
    const session = current.current
    if (!session) return
    if (phase === 'listening' && session.socket?.readyState === WebSocket.OPEN) {
      session.stopping = true
      stopCapture(session)
      setPhase('stopping')
      session.socket.send('finish')
      session.timer = window.setTimeout(() => {
        release(session)
        setPhase('idle')
      }, 10000)
      return
    }
    release(session)
    setPhase('idle')
  }

  function selectLanguage(value: string) {
    if (current.current || (value !== 'ru' && value !== 'en')) return
    localStorage.setItem('efir-speech-language', value)
    setLanguage(value)
    setTranslation('')
    setTranslations([])
    setError('')
    setSuggestion(undefined)
    setLyrics(undefined)
    setTranscript([])
    setCommand(false)
  }

  function selectTranslation(value: string) {
    setTranslation(value)
    setSuggestion(undefined)
  }

  const liveLyrics = phase === 'listening' && lyrics?.context === config.context ? lyrics : undefined
  return { ...choice, language, selectLanguage, input, channel, source, level, silent, phase, startup, matches, transcript, lyrics:liveLyrics,
    isCommand, notice: visible?.notice, error, start, stop, translations, translation, selectTranslation }
}
