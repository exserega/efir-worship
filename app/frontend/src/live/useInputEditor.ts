import { missingInput, useFeatures } from '../transport/features'
import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { connect, findNdi, networkCards, storeInput, useInputs, type Kind, type Source } from '../transport/liveInputs'

export function blank(kind: Kind): Source {
  return { id: crypto.randomUUID(), kind, name: '', address: kind === 'web' ? 'efir:clock' : '', ip: '' }
}

function nextPhoneName(sources: Source[]) {
  const names = new Set(sources.map(source => source.name.toLowerCase()))
  let name = uiText("Телефон")
  for (let i = 2; names.has(name.toLowerCase()); i++) name = uiText("Телефон ") + i
  return name
}

export const inputHelp: Record<Kind, string> = {
  web: uiText("Страница отображается без звука и управления. Вход в аккаунт не поддерживается."),
  phone: uiText("Подключите телефон к Wi-Fi площадки. Отсканируйте QR и подтвердите подключение на ПК. Передаётся только видео."),
  windows: uiText("Подходят веб-камеры и карты захвата Windows. Поиск запросит доступ к камере."),
  ndi: uiText("Запустите передачу на устройстве. Для другой подсети укажите IP отправителя."),
}

/** Черновик источника видео: общая логика окна вставки и страницы «Видеоввод». */
export function useInputEditor({ initial, selected, listed, onSaved }: {
  initial?: Kind; selected?: string | null; listed: boolean; onSaved?: (source: Source) => void
}) {
  const { sources, phases, connections } = useInputs()
  const [draft, set] = useState(() => (listed ? sources.find(source => source.id === selected) :
    sources.find(source => !initial || (initial === 'web') === (source.kind === 'web')))
    ?? blank(listed ? 'phone' : initial ?? 'phone'))
  const [cards, setCards] = useState<string[] | null>(null)
  const [attempt, retry] = useState(0)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [senders, setSenders] = useState<string[]>([])
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [signal, report] = useState(false)
  const [received, mark] = useState(false)
  useEffect(() => { if (signal) mark(true) }, [signal])
  const { id, kind, address, ip } = draft
  const stored = sources.find(s => s.id === id)
  const phase = phases.get(id)
  const invitation = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (phase?.url) invitation.current?.scrollIntoView({ block: 'nearest' })
    if (phase?.pending) controls.current?.scrollIntoView({ block: 'nearest' })
  }, [phase?.url, phase?.pending])
  const active = connections.has(id)
  const dirty = JSON.stringify(stored) !== JSON.stringify(draft)
  const web = kind === 'web'
  const phone = kind === 'phone'
  const defaultName = phone ? stored?.name || nextPhoneName(sources) : ''
  const name = draft.name.trim() || defaultName
  const features = useFeatures()
  const available = (code:Kind) => !missingInput(features,code)
  const missing = !available(kind)
  const valid = !missing && !!name && (kind === 'windows' || (phone ? !!cards?.includes(ip) : !!address.trim()))
  const inputs = sources.filter(s => !initial || (initial === 'web') === (s.kind === 'web'))

  useEffect(() => {
    if (kind !== 'phone') return
    let cancelled = false
    setCards(null)
    networkCards().then(items => {
      if (cancelled) return
      setCards(items)
      set(d => d.kind === 'phone' && d.id === id && !items.includes(d.ip) && items.length &&
        !connections.has(d.id) ? { ...d, ip:items[0] } : d)
    }).catch(() => {
      if (cancelled) return
      setCards([])
      fail(uiText("Не удалось получить адреса ПК. Проверьте связь с пультом."))
    })
    return () => { cancelled = true }
  }, [kind, id, attempt, connections])

  function change(source: Source) {
    report(false)
    mark(false)
    set(source)
    fail('')
    setSenders([])
  }

  function refreshCards() {
    fail('')
    retry(n => n + 1)
  }

  async function scan() {
    wait(true)
    fail('')
    try {
      if (kind === 'windows') {
        const stream = await navigator.mediaDevices.getUserMedia({ video:true, audio:false })
        stream.getTracks().forEach(track => track.stop())
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter(device => device.kind === 'videoinput'))
      } else {
        const items = await findNdi(ip.trim())
        setSenders(items)
        if (!items.length) fail(uiText("В сети нет видимых источников. Запустите передачу NDI и повторите поиск."))
      }
    } catch (e) {
      fail(kind === 'windows' ? uiText("Проверьте доступ к камере в Windows.") : (e as Error).message)
    } finally { wait(false) }
  }

  function save(start: boolean) {
    if (!valid) return
    if (web && address !== 'efir:clock') {
      try {
        const page = new URL(address)
        if (page.protocol !== 'https:' || page.username || page.password || page.port) throw new Error()
      } catch {
        fail(uiText("Введите адрес HTTPS без пароля и нестандартного порта."))
        return
      }
    }
    const item = { ...draft, name, address:address.trim(), ip:ip.trim() }
    if (sources.some(s => s.id !== id && s.name.toLowerCase() === item.name.toLowerCase())) {
      fail(uiText("Это имя уже занято. Введите другое."))
      return
    }
    if (start && web && address !== 'efir:clock' &&
        !confirm(uiText("Разрешить «Эфиру» открыть эту страницу и загрузить её ресурсы?\n") + item.address)) return
    try {
      storeInput(item)
      set(item)
      onSaved?.(item)
      fail('')
      if (start) connect(item)
    } catch { fail(uiText("Не удалось сохранить источник в профиле пульта.")) }
  }

  function remove(afterwards?: () => void) {
    if (!stored || !confirm(uiText("Удалить источник «") + stored.name + uiText("»? Связанные слайды останутся без изображения."))) return
    try {
      storeInput(stored, true)
      afterwards?.()
    } catch { fail(uiText("Не удалось удалить источник из профиля пульта.")) }
  }

  return {
    available, missing, sources, inputs, connections, phases, draft, set, change, cards, refreshCards, devices, senders,
    error, fail, busy, signal, report, received, mark, stored, phase, active, dirty, web, phone,
    defaultName, name, valid, help: inputHelp[kind], scan, save, remove, invitation, controls,
  }
}

export type InputEditor = ReturnType<typeof useInputEditor>
