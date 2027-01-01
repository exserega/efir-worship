import { uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import { type LucideIcon, Check, CircleX, Film, Layers, Monitor, Music2, Presentation, Send, Signpost, Timer, Workflow } from 'lucide-react'
import type { ClearLayer, Slide, SlideActions as Actions, SlideView, State } from '../protocol'
import { api } from '../transport/http'
import { library } from '../media/AudioDock'
import { mediaUrl, type MediaAsset, type MediaPlaylist } from '../media/types'
import { activeActions, basicView, sections, type Section } from './slideTools'

export const actionIcons: Record<Section,LucideIcon> = {
  clear:CircleX, audience:Monitor, stage:Presentation, destination:Signpost, timer:Timer, prop:Layers,
  message:Send, media:Film, audio:Music2, macro:Workflow,
}
const layers: Partial<Record<ClearLayer,string>> = {
  media:uiText("Мультимедиа"), prop:uiText("Оверлеи"), message:uiText("Сообщение в зале и OBS"), stage_note:uiText("Подсказка на сцене"),
}

function flatten(nodes: MediaPlaylist[]): MediaPlaylist[] {
  return nodes.flatMap(n => [n, ...flatten(n.children)])
}

export function MediaChoice({ audio, source, set }: { audio: boolean; source: string; set: (s:string) => void }) {
  const [data, load] = useState<[MediaAsset[],MediaPlaylist[]]>()
  const [error, fail] = useState('')
  const [search, filter] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const request = audio ? library(signal) : Promise.all([api<MediaAsset[]>('/api/media',{ signal }),
      api<MediaPlaylist[]>('/api/media/playlists',{ signal }).then(flatten)])
    request.then(load).catch(e => { if (!signal.aborted) fail(e.message) })
    return () => controller.abort()
  }, [audio])
  if (!data) return <p>{error || uiText("Загрузка…")}</p>
  const matches = (item: { name:string }) => item.name.toLowerCase().includes(search.trim().toLowerCase())
  const lists = data[1].filter(l => l.entries.length && matches(l))
  const files = data[0].filter(matches)
  const prefix = audio ? 'audio/' : 'playlist/'
  const available = (audio && source === 'stop') || data[0].some(f => f.id === source) || data[1].some(g => prefix + g.id === source && g.entries[0]?.asset_id)
  return <>
    {source && !available && <small role="alert">{uiText("Запись недоступна. Выберите другую или снимите действие.")}</small>}
    <input type="search" placeholder={uiText("Найти файл или плейлист")} aria-label={uiText("Найти файл или плейлист")}
      value={search} onChange={e => filter(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault() }}/>
    <div className="cue-sources">
      <button type="button" aria-pressed={!source} onClick={() => set('')}>{uiText("Без действия")}</button>
      {audio && <button type="button" aria-pressed={source === 'stop'} onClick={() => set('stop')}>{uiText("Остановить музыку и эффекты")}</button>}
      {lists.map(l => <button key={l.id} type="button" disabled={!l.entries[0].asset_id}
        aria-pressed={source === prefix + l.id} onClick={() => set(prefix + l.id)}>{uiText("Плейлист · ")}{l.name}</button>)}
      {files.map(f => <button key={f.id} type="button" aria-pressed={source === f.id} onClick={() => set(f.id)}>
        {f.kind === 'image' ? <img loading="lazy" alt="" src={mediaUrl(f)}/> : audio ? <Music2 size={16}/> : <Film size={16}/>}
        <span>{f.name}</span></button>)}
      {!lists.length && !files.length && <p>{search ? uiText("Ничего не найдено") : uiText("Добавьте файлы в медиатеку.")}</p>}
    </div>
    <small>{audio ? uiText("Запуск на пульте показа. Продолжение зависит от режима дорожки.") :
      uiText("Запуск фоном. В плейлисте сработает первая запись и её следующие вставки.")}</small>
  </>
}

export function SlideActions({ state, item, change, initial }: {
  state: State; item: Slide; change: (s:Slide) => void; initial: Section
}) {
  const [tab, select] = useState(initial)
  const active = activeActions(item)
  const a = item.actions ?? {}
  const v = item.view ?? basicView
  function patch(p: Partial<Actions>) { change({ ...item, actions:{ ...a,...p } }) }
  function view(p: Partial<SlideView>) { change({ ...item, view:{ ...v,...p } }) }
  function pick(name: string, value: string | null | undefined, list: Record<string,string>, set:(s:string)=>void) {
    return <label>{name}<select aria-label={name} value={value ?? ''} onChange={e => set(e.target.value)}>
      {value && !list[value] && <option value={value}>{uiText("Недоступно")}</option>}
      {Object.entries(list).map(([id,text]) => <option key={id} value={id}>{text}</option>)}
    </select></label>
  }
  function resource(id: 'timer'|'macro'|'prop', items: { id:string; name:string }[] = []) {
    return <>{pick(sections[id],a[id],{ '':uiText("Без действия"), ...Object.fromEntries(items.map(x => [x.id,x.name])) },
      value => patch({ [id]:value || null }))}
      {!items.length && <small>{uiText("Список пуст. Создайте элемент в разделе «")}{id === 'prop' ? uiText("Оверлеи") : id === 'timer' ? uiText("Таймеры") : uiText("Макросы")}{uiText("» пульта.")}</small>}</>
  }

  return <div className="slide-bindings">
    <nav aria-label={uiText("Действия при показе")}>{(Object.keys(sections) as Section[]).map(k => {
      const Icon = actionIcons[k]
      return <button type="button" key={k} aria-label={sections[k]} aria-description={active.includes(k) ? uiText("Настроено") : undefined} aria-pressed={k===tab} onClick={() => select(k)}>
        <Icon size={15}/><span>{sections[k]}</span>{active.includes(k) && <Check size={14} aria-label={uiText("Настроено")}/>}</button>
    })}</nav>
    <section key={tab}>
      {!!active.length && <div className="cue-summary"><small>{uiText("При показе · ")}{active.length}</small>
        {active.map(key => <button type="button" key={key} title={uiText("Снять действие")} aria-label={uiText("Снять действие · ") + sections[key]}
          onClick={() => {
            if (key === 'audience') view({ audience:'normal' })
            else if (key === 'destination') view({ destination:'all' })
            else if (key === 'message') patch({ message:'', stage_note:'' })
            else patch({ [key]:undefined })
          }}>{sections[key]} ×</button>)}
      </div>}
      {tab === 'clear' && <><strong>{uiText("Снять перед показом")}</strong>
        {(Object.keys(layers) as ClearLayer[]).map(k => <label key={k} className="cue-check">
          <input type="checkbox" checked={a.clear?.includes(k) ?? false} onChange={e =>
            patch({ clear:e.target.checked ? [...a.clear ?? [],k] : a.clear?.filter(x => x !== k) })}/>{layers[k]}</label>)}</>}
      {tab === 'audience' && pick(uiText("Слои в зале"),v.audience,{ normal:uiText("Слайд и фон"),slide:uiText("Без медиафона"),media:uiText("Только медиафон") },
        audience => view({ audience:audience as SlideView['audience'] }))}
      {tab === 'destination' && <>
        {pick(uiText("Где виден слайд"),v.destination,{ all:uiText("Все включённые выходы"), audience:uiText("Только зал"),stage:uiText("Только сцена"),obs:uiText("Только OBS") },
          destination => view({ destination:destination as SlideView['destination'] }))}
        <small>{uiText("На остальных выходах текст слайда скрыт. Фон и другие слои управляются отдельно.")}</small></>}
      {tab === 'stage' && pick(uiText("Макет основной сцены"),a.stage,{ '':uiText("Не менять"),standard:uiText("Текущий и следующий"),slides:uiText("Как в зале"),lyrics:uiText("Текст песни"),timer:uiText("Таймер") },
        stage => patch({ stage:(stage || null) as Actions['stage'] }))}
      {tab === 'timer' && <>{resource('timer',state.timers)}
        {a.timer && pick(uiText("При показе"),a.operation ?? 'start',{ start:uiText("Запустить / продолжить"), restart:uiText("Начать заново"),pause:uiText("Пауза"),reset:uiText("Сбросить") },
          operation => patch({ operation:operation as Actions['operation'] }))}
        <small>{uiText("Выходы для цифр задаются в разделе «Таймеры».")}</small></>}
      {tab === 'macro' && resource('macro',state.macros)}
      {tab === 'prop' && resource('prop',state.props?.filter(p => !p.qr && p.blocks.length))}
      {tab === 'message' && <>{(['message','stage_note'] as const).map(k => <label key={k}>
        {k === 'message' ? uiText("Сообщение в зале и OBS") : uiText("Подсказка на сцене")}
        <textarea rows={3} maxLength={240} value={a[k] ?? ''} onChange={e => patch({ [k]:e.target.value })}/></label>)}</>}
      {(tab === 'media' || tab === 'audio') && <MediaChoice audio={tab === 'audio'} source={a[tab] ?? ''} set={value => patch({ [tab]:value })}/>}
    </section>
  </div>
}
