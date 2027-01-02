import { missingInput, useFeatures } from '../transport/features'
import { uiText } from '../i18n.ts'
import { Camera, Globe, Plus, Radio, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { useInputs, type Kind } from '../transport/liveInputs'
import { entry } from './catalog'
import { Group, Pill, type Tone } from './ui'
import { VideoEditor, kindNames } from './VideoEditor'

const icons: Record<Kind, typeof Camera> = { phone: Smartphone, ndi: Radio, windows: Camera, web: Globe }

export function VideoPage() {
  const features = useFeatures()
  const { sources, connections, phases } = useInputs()
  const [selection, select] = useState<string | null>(sources[0]?.id ?? null)
  const [creating, create] = useState(false)
  const selected = selection === null ? null :
    sources.find(source => source.id === selection)?.id ?? sources[0]?.id ?? null
  const editing = selected !== null || creating

  return <>
    <Group title={uiText("Источники")} id="video.sources" hint={entry('video.sources').hint}>
      <nav aria-label={uiText("Источники видео")} className="pref-list">
        {sources.map(source => {
          const active = connections.has(source.id)
          const phase = phases.get(source.id)
          const [tone, status]: [Tone, string] = missingInput(features,source.kind)
            ? ['warn', uiText("Компонент не установлен")] : !active ? ['off', uiText("Отключён")] : phase?.url || phase?.pending ? ['warn', uiText("Ожидание")] :
            phase?.connecting || (source.kind === 'phone' && !phase?.transport) ?
              ['off', uiText("Подключение…")] : ['ok', uiText("Подключён")]
          const Icon = icons[source.kind]
          return <button key={source.id} className="pref-row pref-pick" aria-current={source.id === selected ? 'true' : undefined}
            onClick={() => { select(source.id); create(false) }}>
            <Icon size={16} aria-hidden="true"/>
            <span className="pref-label"><span className="pref-name">{source.name}</span>
              <span className="pref-detail">{kindNames[source.kind]}</span></span>
            <Pill tone={tone}>{status}</Pill>
          </button>
        })}
        {!!sources.length && <div className="pref-actions">
          <button aria-current={editing && selected === null ? 'true' : undefined}
            onClick={() => { select(null); create(true) }}><Plus size={14} aria-hidden="true"/>{uiText("Новый источник")}</button>
        </div>}
        {!sources.length && <div className="pref-empty">
          <strong>{uiText("Добавьте первый источник")}</strong>
          <span>{(Object.keys(kindNames) as Kind[]).filter(k => !missingInput(features,k)).map(k => kindNames[k]).join(', ')}</span>
          <button className="pref-primary" aria-current={creating ? 'true' : undefined} onClick={() => create(true)}>
            <Plus size={14} aria-hidden="true"/>{uiText("Новый источник")}</button>
        </div>}
      </nav>
    </Group>
    {editing && <VideoEditor key={selected ?? 'new'} selected={selected} onSaved={source => { select(source.id); create(false) }}/>}
  </>
}
