import { uiText } from '../i18n.ts'
import type { useVoice } from '../scripture/useVoice'
import type { TranslationFeed } from '../translation/useTranslation'
import type { Devices } from './devices'
import { InputSettings } from './InputSettings'
import { OutputSettings } from './OutputSettings'
import { Group, Row } from './ui'

export function AudioPage({ voice, devices, feed, active }: {
  voice: ReturnType<typeof useVoice>; devices: Devices; feed: TranslationFeed; active: boolean
}) {
  const missing = !devices.outputs.length || (voice.input === 'browser' && !devices.inputs.length)
  // Маршруты звука продолжают работать и на других страницах, поэтому страница только скрывается.
  return <div hidden={!active}>
    {active && (missing || devices.issue) && <Group title={uiText("Доступ к устройствам")} error={devices.issue || undefined}>
      <Row name="audio.access" label={uiText("Список устройств")}
        detail={uiText("Windows может скрывать устройства. Пульт кратко включит микрофон без записи")}>
        <button disabled={devices.busy || voice.phase !== 'idle'} onClick={devices.reveal}>
          {devices.busy ? uiText("Запрос доступа…") : uiText("Открыть список устройств")}
        </button>
      </Row>
    </Group>}
    <OutputSettings devices={devices}/>
    {active && <InputSettings voice={voice} devices={devices} feed={feed}/>}
  </div>
}
