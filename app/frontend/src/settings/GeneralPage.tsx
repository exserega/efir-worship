import { FolderOpen, ImageIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { mediaUrl, type MediaAsset } from '../media/types'
import { stageHost } from '../presentation/StageMonitors'
import { defaultPreferences, type Command, type Preferences, type State } from '../protocol'
import { audience, stage, type Displays } from '../screens/outputs'
import { dataInfo, formatBytes, makeBackup, reveal, type DataInfo } from '../transport/data'
import { returnDeskSettings } from '../transport/deskSettings'
import { api } from '../transport/http'
import { uploadMedia } from '../transport/mediaOrigins'
import { setLibraryVisibility, useLibraryVisibility } from './libraryVisibility'
import { ShowKeySettings } from './ShowKeySettings'
import { Group, IconButton, Kbd, Row, Segmented, Switch, labelId, requestError } from './ui'

type Props = {
  state: State; connected: boolean; command: (cmd: Command) => Promise<boolean>; displays?: Displays | null
}
type Issue = { group: string; message: string; retry: () => void }
type Targets = 'audience' | 'stage' | 'both'

const fileName = (path: string) => path.split(/[\\/]/).pop() || path
const stamp = (iso: string) => new Date(iso).toLocaleString('ru-RU',
  { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const targetOptions = [
  { value: 'audience', label: 'Зал' }, { value: 'stage', label: 'Сцена' }, { value: 'both', label: 'Оба' },
] satisfies { value: Targets; label: string }[]

function Thumbnail({ id, onMissing }: { id?: string | null; onMissing: () => void }) {
  if (!id) return <span className="pref-thumb" data-empty=""><ImageIcon size={16} aria-hidden="true"/></span>
  return <span className="pref-thumb">
    <img alt="Логотип" src={mediaUrl({ id })} onError={onMissing}/>
  </span>
}

function useLogoFile(id: string | null | undefined, connected: boolean) {
  const [asset, setAsset] = useState<MediaAsset>()
  useEffect(() => {
    setAsset(undefined)
    if (!id || !connected) return
    const controller = new AbortController()
    void api<MediaAsset[]>('/api/media', { signal: controller.signal })
      .then(items => setAsset(items.find(item => item.id === id))).catch(() => undefined)
    return () => controller.abort()
  }, [id, connected])
  return asset
}

/** Назначенный монитор выхода для строк запуска. */
function monitor(displays: Displays | null | undefined, route: string) {
  if (!stageHost || !displays) return { text: 'Окно выхода в браузере', ready: true }
  if (displays.rehearsal) return { text: 'Репетиция · мониторы скрыты', ready: true }
  const slot = displays.slots?.find(item => item.slot === route)
  if (!slot) return { text: 'Монитор не назначен', ready: false }
  if (slot.status === 'missing') return { text: 'Монитор отключён · ' + slot.label, ready: false }
  return { text: slot.label, ready: true }
}

export function GeneralPage({ state, connected, command, displays }: Props) {
  const libraryVisible = useLibraryVisibility()
  const [temporary, setTemporary] = useState(false)
  const prefs = state.preferences ?? defaultPreferences
  const [info, setInfo] = useState<DataInfo>()
  const [infoRequest, reload] = useState(0)
  const [dataIssue, setDataIssue] = useState('')
  const [issue, setIssue] = useState<Issue | null>(null)
  const [busy, setBusy] = useState(false)
  const [missing, setMissing] = useState('')
  const picker = useRef<HTMLInputElement>(null)
  const logo = prefs.logo_asset_id
  const asset = useLogoFile(logo, connected)
  const locked = !connected || busy

  useEffect(() => {
    if (!connected) return
    const controller = new AbortController()
    setDataIssue('')
    void dataInfo(controller.signal).then(setInfo).catch(() => {
      if (!controller.signal.aborted) setDataIssue('Сведения о данных недоступны')
    })
    return () => controller.abort()
  }, [connected, infoRequest])

  async function run(group: string, operation: () => Promise<void>, fallback: string) {
    if (!connected || busy) return
    setBusy(true)
    setIssue(null)
    try { await operation() }
    catch (error) {
      setIssue({ group, message: requestError(error, fallback), retry: () => void run(group, operation, fallback) })
    }
    finally { setBusy(false) }
  }

  const groupIssue = (group: string) => issue?.group === group ? { error: issue.message, onRetry: issue.retry } : {}

  async function save(patch: Partial<Preferences>) {
    if (!await command({ action: 'save_preferences', preferences: { ...prefs, ...patch } })) {
      throw new Error('Не удалось сохранить настройки. Проверьте связь и повторите.')
    }
  }

  function upload(file: File) {
    return run('Логотип', async () => {
      if (file.type && !file.type.startsWith('image/')) throw new Error('Для логотипа выберите изображение.')
      const uploaded = await uploadMedia(new URLSearchParams({ filename: file.name }), file)
      if (uploaded.kind !== 'image') throw new Error('Для логотипа выберите изображение.')
      await save({ logo_asset_id: uploaded.id })
    }, 'Не удалось загрузить логотип. Проверьте связь и повторите.')
  }

  const show = (target: 'database' | 'media') => run('Данные', async () => { await reveal(target) },
    'Не удалось открыть Проводник. Проверьте связь и повторите.')

  const targets: Targets = prefs.logo_targets.length > 1 ? 'both' : prefs.logo_targets[0] ?? 'audience'
  const logoDetail = !logo ? 'Не выбрано' : missing === logo ? 'Файл недоступен · выберите другой' :
    asset ? asset.name + ' · ' + formatBytes(asset.size) : 'Изображение выбрано'
  const backups = info?.last_backup ? 'последняя копия ' + stamp(info.last_backup) : 'копий нет'

  return <>
    <Group title="Логотип" {...groupIssue('Логотип')}>
      <Row id="logo.file" detail={logoDetail} warn={!!logo && missing === logo}
        lead={<Thumbnail key={logo} id={logo} onMissing={() => setMissing(logo ?? '')}/>}>
        <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp" hidden
          onChange={event => {
            const file = event.currentTarget.files?.[0]
            event.currentTarget.value = ''
            if (file) void upload(file)
          }}/>
        <button disabled={locked} onClick={() => picker.current?.click()}>{logo ? 'Заменить' : 'Выбрать файл'}</button>
        {logo && <button className="pref-ghost pref-ghost-text" disabled={locked}
          onClick={() => void run('Логотип', () => save({ logo_asset_id: null }), 'Не удалось убрать логотип.')}>Убрать</button>}
      </Row>
      <Row id="logo.targets" detail={<>Кнопка «Логотип» на пульте <span aria-hidden="true">·</span> <Kbd>L</Kbd></>}>
        <Segmented options={targetOptions} value={targets} disabled={locked} labelledBy={labelId('logo.targets')}
          onChange={value => void run('Логотип', () => save({
            logo_targets: value === 'both' ? ['audience', 'stage'] : [value],
          }), 'Не удалось сохранить экраны логотипа.')}/>
      </Row>
    </Group>
    <Group title="При запуске пульта" {...groupIssue('Запуск')}>
      <Row id="startup.service" detail="Защищает план и экраны от случайных правок">
        <Switch labelledBy={labelId('startup.service')} disabled={locked} checked={prefs.startup_service}
          onChange={value => void run('Запуск', () => save({ startup_service: value }), 'Не удалось сохранить параметр запуска.')}/>
      </Row>
      {([['startup.audience', 'startup_audience', audience], ['startup.stage', 'startup_stage', stage]] as const)
        .map(([id, key, route]) => {
          const screen = monitor(displays, route)
          const blocked = !screen.ready && !prefs[key]
          return <Row key={id} id={id} detail={screen.text} warn={!screen.ready}>
            <Switch labelledBy={labelId(id)} disabled={locked || blocked} checked={prefs[key]}
              title={blocked ? 'Сначала назначьте монитор на странице «Экраны»' : undefined}
              onChange={value => void run('Запуск', () => save({ [key]: value }), 'Не удалось сохранить параметр запуска.')}/>
          </Row>
        })}
    </Group>
    <Group title="Левая панель">
      <Row id="panel.library" warn={temporary} detail={temporary
        ? 'Не удалось сохранить выбор. Он действует до закрытия окна.'
        : 'Папки презентаций над плейлистами на этом пульте'}>
        <Switch labelledBy={labelId('panel.library')} checked={libraryVisible}
          onChange={value => setTemporary(!setLibraryVisibility(value))}/>
      </Row>
    </Group>
    <ShowKeySettings/>
    <Group title="Данные" {...groupIssue('Данные')}>
      <Row id="data.database" warn={!!dataIssue} detail={dataIssue || (info && <span role="status" title={info.database.path}>
        {fileName(info.database.path)} · {formatBytes(info.database.bytes)} · {backups}
      </span>)}>
        <IconButton label="Показать базу в Проводнике" disabled={locked || !info} onClick={() => void show('database')}>
          <FolderOpen size={16} aria-hidden="true"/>
        </IconButton>
        <button disabled={locked} onClick={() => void run('Данные', async () => {
          await makeBackup()
          reload(value => value + 1)
        }, 'Не удалось создать копию. Проверьте связь и повторите.')}>Сделать копию</button>
      </Row>
      <Row id="data.desk" detail="Сохраняются вместе с базой">
        <button disabled={locked} onClick={() => {
          if (!confirm('Заменить настройки этого окна сохранёнными? Пульт откроется заново, показ в зале продолжится.')) return
          void run('Данные', async () => { await returnDeskSettings(); location.reload() },
            'Не удалось вернуть настройки. Проверьте связь и повторите.')
        }}>Вернуть</button>
      </Row>
      <Row id="data.media" warn={!!dataIssue} detail={dataIssue || (info && <span title={info.media.path}>
        {formatBytes(info.media.bytes)} · фоны, ролики, музыка
      </span>)}>
        <IconButton label="Показать медиа в Проводнике" disabled={locked || !info} onClick={() => void show('media')}>
          <FolderOpen size={16} aria-hidden="true"/>
        </IconButton>
      </Row>
    </Group>
  </>
}
