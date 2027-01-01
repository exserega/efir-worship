import { uiText } from '../i18n.ts'
import { useState } from 'react'
import { AudioLines, Languages as LanguagesIcon, Play, Settings2, Square, Users } from 'lucide-react'
import type { Command, State } from '../protocol'
import { useAudioChoice } from '../scripture/useAudioChoice'
import { useLanguages, type TranslationFeed } from './useTranslation'
import { translationControl, type TranslationStatus } from '../transport/translation'
import { QrSlides } from './QrSlides'
import { SessionDetails, SessionSettings, TranslationConsent } from './SessionDetails'
import './translation.css'

const phases = {
  off:uiText("Перевод выключен"), connecting:uiText("Подключение…"), waiting:uiText("Ждём слушателей"),
  opening:uiText("Ждём звук"), running:uiText("Перевод идёт"), stopping:uiText("Остановка…"), error:uiText("Перевод прерван"),
}

type Props = {
  state: State
  enabled: boolean
  command: (value: Command) => Promise<boolean>
  error: string
  visible: boolean
}

function listenerCount(value: number) {
  if (value % 100 >= 11 && value % 100 <= 14) return uiText("слушателей")
  if (value % 10 === 1) return uiText("слушатель")
  return [2,3,4].includes(value % 10) ? uiText("слушателя") : uiText("слушателей")
}

export function TranslationDock({visible, feed, ...props}: Props & {feed: TranslationFeed}) {
  const {snapshot,connected,accept} = feed
  return <section id="output-translation" hidden={!visible} aria-label={uiText("Устный перевод")} className="translation-dock"
    data-session={!connected || snapshot?.warning || snapshot?.phase === 'error' ? 'warning' : snapshot?.run_id ? 'on' : 'off'}>
    {visible && (snapshot
      ? <TranslationPanel {...props} key={snapshot.epoch} status={snapshot} connected={connected} accept={accept}/>
      : <p role="status">{uiText("Подключаем панель перевода…")}</p>)}
  </section>
}

type PanelProps = Omit<Props,'visible'> & {
  status: TranslationStatus; connected: boolean; accept: (status: TranslationStatus) => void
}

function TranslationPanel({status,connected,accept,state,enabled,command,error}: PanelProps) {
  const [panel,toggle] = useState<'settings'|'details'|null>(null)
  const [permission,ask] = useState(false)
  const [busy,wait] = useState(false)
  const [failure,report] = useState('')
  const choice = useAudioChoice()
  const { options, change } = useLanguages(status)
  const running = !!status.run_id
  const settings = panel === 'settings'
  const details = running && panel === 'details'
  const listeners = Object.values(status.counts).reduce((sum,count) => sum + count,0)
  const label = listeners + ' ' + listenerCount(listeners)
  const phase = status.phase
  const problem = status.issue ? uiText(status.issue) : (choice.input === 'browser' && !running ? uiText("В настройках выберите вход Dante.") : '')
  const blocked = busy || !connected || phase === 'stopping'
  const note = !connected ? failure
    : failure || status.message || status.warning || problem

  async function send(operation: Parameters<typeof translationControl>[1]) {
    wait(true)
    report('')
    try {
      accept(await translationControl(status.epoch,operation))
    } catch (err) {
      report(err instanceof Error && err.name === 'Error' ? err.message : uiText("Нет ответа. Проверьте состояние перевода."))
    } finally { wait(false) }
  }

  const input = { named: status.named ?? (choice.input === 'efir'), channel: status.channel ?? Number(choice.channel) }
  function start() {
    ask(false)
    if (!blocked && !running && !problem) {
      toggle(null)
      void send({ action:'start', ...input, ...options, consent:true,
        generation:status.generation, allow_insecure:status.insecure })
    }
  }
  return <>
    <div className="translation-session">
      <div className="translation-heading">
        <strong role="status" data-live={connected && phase === 'running'} data-alert={!connected || phase === 'error'}>
          {running ? <AudioLines size={19}/> : <LanguagesIcon size={19}/>}
          {connected ? phases[phase] : uiText("Нет связи")}
        </strong>
        {running && connected && <button aria-label={label} title={uiText("Слушатели и расходы")} aria-expanded={details}
          onClick={() => toggle(details ? null : 'details')}><Users size={17}/>{listeners}<span>{listenerCount(listeners)}</span></button>}
        <button aria-label={uiText("Настройки перевода")} title={uiText("Настройки перевода")} aria-expanded={settings}
          onClick={() => toggle(settings ? null : 'settings')}><Settings2 size={20}/></button>
      </div>
      {running ? <button className="translation-action" disabled={busy || phase === 'stopping'}
        onClick={() => { if (status.run_id) void send({action:'stop',run_id:status.run_id}) }}>
        <Square size={13} fill="currentColor"/>{phase === 'connecting' ? uiText("Отменить подключение") : uiText("Остановить перевод")}
      </button> :
        <button className="translation-action" disabled={blocked || !!problem || !enabled}
          onClick={() => ask(true)}><Play size={18}/>{uiText("Запустить перевод")}</button>}
      {note && <p role="alert">{note}</p>}
      {settings && <SessionSettings status={status} choice={choice} values={running ? status : options}
        change={change} enabled={!blocked} probe={() => void send({action:'probe',...input})}/>}
      {details && connected && <SessionDetails status={status}/>}
    </div>
    <QrSlides state={state} enabled={enabled} command={command} url={status.url} running={running} error={error}/>
    {permission && !running && connected && <TranslationConsent status={status} values={options} input={input}
      close={() => ask(false)} start={start}/>}
  </>
}
