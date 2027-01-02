import { uiText, uiLocale } from '../i18n.ts'
import { RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { defaultPreferences, type Command, type State } from '../protocol'
import { presenterPort, presenterStatus, refreshCatalog, type CatalogStatus, type PresenterStatus } from '../transport/data'
import { networkCards } from '../transport/liveInputs'
import { Group, IconButton, Pill, Row, labelId, requestError, type Tone } from './ui'

type Props = { agape?: CatalogStatus; available: boolean; state: State; connected: boolean; command: (cmd: Command) => Promise<boolean> }
type Issue = { message: string; retry?: () => void }

const stamp = (iso: string) => new Date(iso).toLocaleString(uiLocale,
  { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function catalogState(status?: CatalogStatus): [Tone, string, string?] {
  if (!status) return ['off', uiText("Нет сведений")]
  if (!status.configured) return ['off', uiText("Не подключён")]
  if (status.syncing) return ['off', uiText("Обновление…")]
  const last = status.synced_at ? stamp(status.synced_at) : ''
  if (status.failed) return ['warn', uiText("Ошибка обновления"), last && uiText("Последняя копия от ") + last]
  return last ? ['ok', uiText("Обновлён ") + last] : ['off', uiText("Ещё не обновлялся")]
}

const templates = {
  ready: ['ok', uiText("Найдено")], missing: ['warn', uiText("Нужно создать")], invalid: ['warn', uiText("Проверьте поля")],
} satisfies Record<PresenterStatus['template'], [Tone, string]>

export function NetworkPage({ agape, available, state, connected, command }: Props) {
  const prefs = state.preferences ?? defaultPreferences
  const [cards, setCards] = useState<string[] | null>()
  const [addressRequest, requestAddresses] = useState(0)
  const [effective, setEffective] = useState<number>()
  const [draft, setDraft] = useState<string>()
  const [checking, setChecking] = useState(false)
  const [bridge, setBridge] = useState<PresenterStatus | 'failed'>()
  const [bridgeIssue, setBridgeIssue] = useState<Issue | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const [notice, report] = useState('')
  const [issue, setIssue] = useState<Issue | null>(null)
  const port = draft ?? String(prefs.propresenter_port ?? effective ?? '')
  const validPort = port === '' || (Number(port) >= 1 && Number(port) <= 65535)

  useEffect(() => {
    if (!connected) return
    let current = true
    setCards(null)
    void networkCards().then(addresses => {
      if (current) setCards(addresses)
    }).catch(() => {
      if (current) setCards(undefined)
    })
    return () => { current = false }
  }, [connected, addressRequest])

  useEffect(() => {
    if (!connected) return
    let current = true
    void presenterPort().then(value => { if (current) setEffective(value.port) }).catch(() => undefined)
    return () => { current = false }
  }, [connected, prefs.propresenter_port])

  async function check() {
    if (!connected || checking) return
    if (!validPort) {
      setBridgeIssue({ message: uiText("Введите порт от 1 до 65535.") })
      return
    }
    setChecking(true)
    setBridgeIssue(null)
    // Без правки проверяем действующий порт и ничего не сохраняем.
    // Пустое поле возвращает порт по умолчанию — сохраняем null, если он был задан.
    const value = draft === undefined || port === '' ? undefined : Number(port)
    const nextPort = draft === undefined ? prefs.propresenter_port : value ?? null
    try {
      const result = await presenterStatus(draft === undefined ? undefined : value)
      setBridge(result)
      if (nextPort !== prefs.propresenter_port &&
        !await command({ action: 'save_preferences', preferences: { ...prefs, propresenter_port: nextPort } })) {
        setBridgeIssue({ message: uiText("Связь есть, но порт не сохранён. Проверьте связь с сервером."), retry: () => void check() })
        return
      }
      // Режим «Только Писание» использует этот порт при следующем открытии.
      try { localStorage.setItem('efir-propresenter-port', String(result.port)) } catch { /* Хранилище браузера недоступно. */ }
      setDraft(undefined)
      setEffective(result.port)
    } catch (error) {
      setBridge('failed')
      setBridgeIssue({
        message: requestError(error, uiText("Не удалось связаться с ProPresenter. Проверьте, что он запущен и порт совпадает.")),
        retry: () => void check(),
      })
    } finally { setChecking(false) }
  }

  async function refresh() {
    if (!connected || !agape?.configured || agape.syncing || refreshing) return
    setRefreshing(true)
    report('')
    setIssue(null)
    try {
      await refreshCatalog()
      report(uiText("Запрошено обновление каталога"))
    } catch (error) {
      setIssue({ message: requestError(error, uiText("Не удалось запросить обновление каталога. Повторите попытку.")), retry: () => void refresh() })
    } finally { setRefreshing(false) }
  }

  const addressState = !connected || cards === undefined ? uiText("Адреса недоступны") :
    cards === null ? uiText("Поиск адресов…") : cards.length ? '' : uiText("Адреса не найдены · подключите ПК к сети")
  const [linkTone, linkText] = checking ? ['off', uiText("Проверка…")] : bridge === 'failed' ? ['warn', uiText("Нет связи")] :
    bridge ? ['ok', uiText("Подключено · ") + bridge.version] : ['off', uiText("Не проверено")]
  const [messageTone, messageText] = bridge && bridge !== 'failed' ? templates[bridge.template] : ['off', uiText("Не проверено")]
  const [catalogTone, catalogText, catalogDetail] = catalogState(agape)

  return <>
    <Group title={uiText("Этот ПК")}>
      <Row id="network.addresses" detail={addressState || uiText("Для телефонов-камер в той же сети")} warn={!!addressState && cards !== null}>
        <div className="pref-chips pref-wide" role="list" aria-labelledby={labelId('network.addresses')}>
          {cards?.map(card => <span key={card} role="listitem" className="pref-code">{card}</span>)}
        </div>
        <IconButton label={uiText("Обновить адреса")} disabled={!connected || cards === null}
          onClick={() => requestAddresses(value => value + 1)}><RefreshCw size={15} aria-hidden="true"/></IconButton>
      </Row>
    </Group>
    <Group title="ProPresenter" error={bridgeIssue?.message} onRetry={bridgeIssue?.retry}>
      <Row id="network.propresenter"
        detail={prefs.propresenter_port != null ? uiText("Сохранён в настройках") : uiText("Значение по умолчанию")}>
        <Pill tone={linkTone as Tone}>{linkText}</Pill>
        <input className="pref-port" inputMode="numeric" aria-labelledby={labelId('network.propresenter')}
          aria-invalid={!validPort} placeholder="50001" value={port}
          disabled={!connected || checking} onChange={event => {
            setDraft(event.currentTarget.value.replace(/\D/g, '').slice(0, 5))
            setBridgeIssue(null)
          }} onKeyDown={event => {
            if (event.key === 'Enter') void check()
          }}/>
        <button disabled={!connected || checking} onClick={() => void check()}>{uiText("Проверить")}</button>
      </Row>
      <Row id="network.message" detail={uiText("Пульт управляет только этим сообщением")}>
        <Pill tone={messageTone as Tone}>{messageText}</Pill>
      </Row>
    </Group>
    {available && <Group title="Agape" error={issue?.message} onRetry={issue?.retry}>
      <Row id="network.agape" detail={notice || catalogDetail || uiText("Песни и сет-листы филиала")}>
        <span role="status"><Pill tone={catalogTone}>{catalogText}</Pill></span>
        <button disabled={!connected || !agape?.configured || agape.syncing || refreshing}
          title={agape && !agape.configured ? uiText("Каталог Agape не подключён на этом ПК") : undefined} onClick={() => void refresh()}>{uiText("Обновить")}</button>
      </Row>
    </Group>}
  </>
}
