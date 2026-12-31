import { Check } from 'lucide-react'
import type { useVoice } from '../scripture/useVoice'
import { languageNames } from '../translation/SessionDetails'
import { useLanguages } from '../translation/useTranslation'
import type { Source, TranslationStatus } from '../transport/translation'
import { Group, Pill, Row, labelId, type Tone } from './ui'

type Props = {
  status: TranslationStatus
  voice: ReturnType<typeof useVoice>
  openInput: () => void
}

function serviceState(status: TranslationStatus): [Tone, string] {
  if (status.issue) return ['warn', 'Не настроен']
  if (status.phase === 'running') return ['ok', 'Переводит']
  if (status.phase === 'waiting') return ['ok', 'Ждёт слушателей']
  if (status.run_id) return ['off', 'Подключение…']
  return ['off', 'Остановлен']
}

/** Технические сведения о сервисе — только в подсказке «?». */
function serviceHint(status: TranslationStatus) {
  return [
    status.project && `Vertex AI · проект ${status.project} · ${status.location}.`,
    status.model && `Модель ${status.model}.`,
    status.api && `Agape · ${status.api}.`,
    status.issue && 'Настройка на ПК — app/Setup-Translation.ps1.',
  ].filter(Boolean).join(' ') || 'Перевод работает через облачный сервис после согласия оператора.'
}

export function TranslationSettings({ status, voice, openInput }: Props) {
  const { options, change } = useLanguages(status)
  const values = status.run_id ? status : options
  const busy = !!status.run_id
  const named = status.named ?? (voice.input === 'efir')
  const channel = status.channel ?? Number(voice.channel)
  const unavailable = voice.input === 'browser' && !status.run_id
  const input = unavailable ? 'Выберите Dante Via для совместной работы с Писанием' :
    'Dante Via · ' + (named ? 'Efir.Audio' : 'Python') + (channel ? ' · правый канал' : ' · левый канал')
  const [tone, text] = serviceState(status)
  const locked = busy ? 'Остановите перевод, чтобы изменить языки' : undefined

  return <>
    <Group title="Языки">
      <Row id="translation.source" detail={locked}>
        <select aria-labelledby={labelId('translation.source')} value={values.source} disabled={busy}
          onChange={event => change({ ...values, source: event.currentTarget.value as Source })}>
          <option value="auto">Авто</option><option value="ru">Русский</option><option value="en">Английский</option>
        </select>
      </Row>
      <Row id="translation.languages" className="pref-row-stack" detail="Слушатели выбирают язык по QR-коду">
        <div className="pref-chips" role="group" aria-labelledby={labelId('translation.languages')}>
          {Object.entries(languageNames).map(([key, name]) => {
            const selected = values.langs.includes(key)
            return <label key={key} className="pref-chip">
              <input type="checkbox" checked={selected} disabled={busy || (selected && values.langs.length === 1)}
                onChange={() => change({ ...values,
                  langs: selected ? values.langs.filter(lang => lang !== key) : [...values.langs, key] })}/>
              {selected && <Check size={12} aria-hidden="true"/>}{name}
              {values.source === key && <small>оригинал</small>}
            </label>
          })}
        </div>
      </Row>
    </Group>
    <Group title="Подключение">
      <Row id="translation.input" detail={input} warn={unavailable}>
        <button onClick={openInput}>Изменить</button>
      </Row>
      <Row id="translation.service" hint={serviceHint(status)} detail={status.issue || 'Облачный перевод речи'}
        warn={!!status.issue}>
        <Pill tone={tone}>{text}</Pill>
      </Row>
    </Group>
  </>
}
