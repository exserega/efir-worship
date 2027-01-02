import { closingQuote, uiText } from '../i18n.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ClipBounds, MarkerList } from './ClipControls'
import { MediaLooks, validLook } from './MediaLooks'
import { Crop, X, Info, Settings2, Play, Blend, SlidersHorizontal, Flag } from 'lucide-react'
import { usageNote } from '../transport/usage'
import type { useMediaActions } from './useMediaActions'
import { FileInfo, useFileDetails } from './FileInfo'
import { TransitionGallery } from './TransitionGallery'
import { AudioPreview } from './AudioPreview'
import { InspectorPreview } from './InspectorPreview'
import type { MediaFit } from './types'
import { alpha, audioPlayback, defaults, endings, mode, playback, shortScaling, type Options, type Row } from './options'
import './inspector.css'
import './clip-controls.css'

type Props = { stopMusic?: () => void; actions: ReturnType<typeof useMediaActions>; rows: Row[]; fit: MediaFit; scope: string }

export function MediaInspector({ actions, rows, fit, scope, stopMusic }: Props) {
  const { target, panel, patch } = actions.dialog!
  const { row } = target
  const [replacement, setReplacement] = useState<{ file: File; url: string }>()
  useEffect(() => () => { if (replacement) URL.revokeObjectURL(replacement.url) }, [replacement])
  const file = replacement ? { ...row.file!, previewUrl: replacement.url, name: replacement.file.name,
    content_type: replacement.file.type, size: replacement.file.size, poster: false } : row.file!
  const audio = file.kind === 'audio'
  const video = file.kind === 'video'
  const deleting = panel === 'Удалить'
  const [usage, setUsage] = useState('')
  const removed = row.file!.id
  useEffect(() => {
    if (!deleting || scope.includes('/') || row.file!.kind === 'audio') return
    let shown = true
    void usageNote('media', removed).then(note => { if (shown) setUsage(note) })
    return () => { shown = false }
  }, [deleting, scope, removed])
  const small = deleting || panel === 'Переименовать'
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const data = actions.initial(row)
  const [name, setName] = useState(data.name)
  const [tab, setTab] = useState<string>(panel)
  const [o, setOptions] = useState<Options>({ ...data.options, ...patch,
    ...(audio && data.options.sound_effect && data.options.audio_playback === 'next' && { audio_playback: 'once' as const }) })
  const [follow, setFollow] = useState(data.follow)
  const [broken, setBroken] = useState(false)
  const details = useFileDetails(small ? undefined : file)
  const jump = useRef<((at:number)=>void) | null>(null)
  const capture = useRef<(() => number) | null>(null)
  const [cropResult,setCropResult] = useState<HTMLDivElement | null>(null)
  const [cropDraft, setCropDraft] = useState<number[] | null>(null)
  const [dimensions, setDimensions] = useState('')
  const gallery = tab === 'Переходы'
  const title = small ? uiText(panel) : gallery ? uiText("Переходы") : audio ? uiText("Свойства аудио") : video ? uiText("Свойства видео") : uiText("Свойства изображения")
  const tabs = [
    { name: 'Свойства', label: uiText("Файл"), Icon: Info },
    ...audio ? [] : [{ name: 'Настройки', label: uiText("Показ"), Icon: Settings2 }],
    { name: 'Воспроизведение', label: video || audio ? uiText("Воспроизведение") : uiText("Время"), Icon: Play },
    ...audio ? [] : [{ name: 'Коррекция', label: uiText("Коррекция"), Icon: SlidersHorizontal },
      { name: 'Переходы', label: uiText("Переходы"), Icon: Blend }],
    ...video || audio ? [{ name:'Метки', label:uiText("Метки"), Icon:Flag }] : [],
  ]
  const section = tabs.find(t=>t.name===tab)?.label
  const [dirty, setDirty] = useState(Boolean(patch))
  const [leaving, setLeaving] = useState(false)
  const behavior = mode(o)
  const next = rows[rows.findIndex(r => r.key === row.key) + 1]
  const busy = actions.saving
  const set = (change: Partial<Options>) => { setDirty(true); setOptions(prev => ({ ...prev, ...change })) }

  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    if (small) input.current?.select()
    else if (audio) input.current?.focus()
    else if (patch) element.querySelector<HTMLInputElement>('.cue-settings input[type=number]')?.select()
    else element.querySelector<HTMLButtonElement>('nav button[aria-pressed=true]')?.focus()
    if (deleting) element.querySelector<HTMLButtonElement>('footer button')?.focus()
    return () => element.close()
  }, [deleting])

  useLayoutEffect(()=>{
    const settings = dialog.current?.querySelector('.cue-settings')
    if (settings) settings.scrollTop = 0
  }, [tab, !!cropDraft])

  function leave() {
    if (cropDraft) { setCropDraft(null); return }
    dialog.current?.querySelector('audio')?.pause()
    if (busy) return
    if (dirty && !leaving) setLeaving(true)
    else if (leaving) setLeaving(false)
    else actions.close()
  }

  function field(label: string, key: keyof Options, min: number, max: number, step = 1) {
    return <label>{label}<input type="number" min={min} max={max} required step={step}
      value={Number.isNaN(o[key]) ? '' : Number(o[key])} onChange={e => set({ [key]: e.target.valueAsNumber })}/></label>
  }
  function check(label: string, key: keyof Options) {
    return <label>{label}<input type="checkbox" checked={Boolean(o[key])}
      onChange={e => set({ [key]: e.target.checked })}/></label>
  }
  function choice(label: string, key: keyof Options, labels: Record<string, string>) {
    return <label>{label}<select aria-label={label} value={String(o[key] ?? '')} onChange={e => {
      const v = e.target.value
      const value = key === 'foreground' ? v === 'true' : key === 'rotation' ? Number(v) : v || null
      const change = { [key]: value }
      if (video && mode({ ...o, ...change }) === 'loop') setFollow('')
      set(change)
    }}>{Object.entries(labels).map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></label>
  }

  function replace(source: File) {
    setCropDraft(null)
    setReplacement({ file: source, url: URL.createObjectURL(source) })
    setBroken(false)
    setDimensions('')
    set(video || audio ? { start: 0, stop: 0, duration: 0, poster_time: null, markers:[] } : {})
  }

  const rename = <label className="cue-rename"><span>{small || audio ? uiText("Название") : uiText("Название действия")}</span>
    <input ref={input} title={name} value={name} maxLength={180} required
    onChange={e => { setName(e.target.value); setDirty(true) }}/></label>
  const timed = !video || behavior !== 'loop'
  const invalid = !small && (broken ? uiText("Не удалось открыть файл. Проверьте формат и расположение.") :
    (video || audio) && o.duration && (o.start < 0 || o.start >= (o.stop || o.duration) || o.stop > o.duration) ? uiText("Проверьте точки входа и выхода.") :
    follow && (!timed || (!video && !o.duration)) ? uiText("Для смены материала задайте длительность.") : '')
  const valid = validLook(o) && o.transition_ms >= 100 && o.transition_ms <= 10000 && o.soft_ms >= 100 && o.soft_ms <= 10000 &&
    Object.values(o).every(v => !Number.isNaN(v)) && o.rate >= .25 && o.rate <= 4 &&
    (!o.crop || o.crop.every((v,i)=>Number.isFinite(v) && v>=0 && v+o.crop![(i+2)%4]<100))
  const timing = <>
    <label><span>{uiText("Скорость, ×")}</span><span className="look-value">
      <input type="range" aria-label={uiText("Регулятор скорости")} min=".25" max="4" step=".05"
        value={o.rate || 1} onChange={e=>set({rate:e.target.valueAsNumber})}/>
      <input type="number" aria-label={uiText("Скорость, ×")} required min=".25" max="4" step=".05"
        value={Number.isNaN(o.rate)?'':o.rate} onChange={e=>set({rate:e.target.valueAsNumber})}/>
    </span></label>
  </>
  const previewOptions = valid && o.start >= 0 && !invalid ? o : data.options

  return <dialog className="cue-inspector" data-audio={audio} data-small={small} data-gallery={gallery} data-info={tab === 'Свойства'} ref={dialog} aria-label={title}
    onCancel={e => { e.preventDefault(); leave() }} onContextMenu={e => {
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault()
    }}>
    <form onSubmit={e => {
      e.preventDefault()
      if (cropDraft || busy || !valid || invalid || !name.trim() || (replacement && !dimensions)) return
      dialog.current?.querySelector('audio')?.pause()
      if (deleting) void actions.actDelete(row)
      else void actions.save(row, { name: name.trim(), options: o, follow }, replacement)
    }}>
      <header><h2>{small || gallery ? title : name}</h2>{gallery && <span title={name}>{name}</span>}
        {!small && <nav aria-label={uiText("Свойства материала")}>{tabs.map(({ name, label, Icon }) =>
            <button key={name} type="button" aria-pressed={name === tab} aria-label={label} title={label}
              disabled={!!cropDraft} onClick={() => setTab(name)}><Icon size={16}/><span>{label}</span></button>)}</nav>}
        <button type="button" className="icon-button" aria-label={uiText("Закрыть")} onClick={leave}><X size={17}/></button></header>
      <div className="cue-body" inert={busy}>
        {small ? deleting ? <p>{uiText("Убрать «")}{row.name}{closingQuote} {scope.includes('/') ? uiText("из этого списка") :
          audio ? uiText("из аудиотеки и всех плейлистов") : uiText("из медиатеки и всех списков")}{uiText("? Файл останется на диске. ")}{audio ? uiText("Воспроизведение не прервётся.") : uiText("Текущий показ сохранится.")} {usage}</p> : rename : <>
          {gallery ? <TransitionGallery file={file} options={o} fit={fit} set={set}/> : <>
          {audio ? <AudioPreview key={file.previewUrl ?? file.id} file={file} options={previewOptions} set={set} jump={jump}
            capture={capture} stopMusic={stopMusic} leaving={leaving || busy}
            failed={() => setBroken(true)} duration={seconds => {
              setDimensions(String(seconds))
              setOptions(prev => ({ ...prev, duration: seconds }))
            }}/> : <InspectorPreview key={file.previewUrl ?? file.id} file={file} options={previewOptions} set={set} jump={jump}
            crop={cropDraft} changeCrop={setCropDraft} result={cropResult}
            fit={o.fit ?? fit} size={setDimensions} details={details}
            capture={capture} failed={() => setBroken(true)}
            duration={seconds => setOptions(prev => prev.duration === seconds ? prev : { ...prev, duration: seconds })}/>}
          <section className="cue-settings">
            {cropDraft ? <>
              <h3>{uiText("Обрезка")}</h3>
              <p>{uiText("Тяните за углы или стороны рамки. Чтобы переместить выделение, потяните внутри него.")}</p>
              <div className="crop-result" ref={setCropResult}/>
              <p>{uiText("Предпросмотр с выбранным масштабом и поворотом")}</p>
            </> : <>
            <h3>{section}</h3>
            {(audio || video) && <ClipBounds options={o} set={set} read={()=>capture.current?.() ?? 0}/>}
            {!audio && (tab==='Настройки' || tab==='Свойства') && <div className="crop-tools">
              <button type="button" className="button" disabled={!dimensions} onClick={()=>{
                if (video) capture.current?.()
                setCropDraft(o.crop ?? [0,0,0,0])
              }}><Crop size={15}/>{o.crop?uiText("Изменить обрезку"):uiText("Обрезать")}</button>
              {o.crop && <button type="button" className="button" onClick={()=>set({crop:null})}>{uiText("Снять обрезку")}</button>}
            </div>}
            {tab === 'Свойства' && <>
              {rename}
              <FileInfo file={file} options={o} dimensions={dimensions} details={details}
                replace={replace} capture={() => set({ poster_time: Math.min(capture.current!(),Math.max(0,o.duration-.001)) })} reset={() => set({ poster_time: null })}/>
            </>}
            {tab === 'Метки' && <MarkerList options={o} set={set} seek={at=>jump.current?.(at)}/>}
            {audio && tab === 'Свойства' && <>
              {choice(uiText("По окончании"), 'audio_playback', o.sound_effect
                ? { once: audioPlayback.once, loop: audioPlayback.loop } : audioPlayback)}
              <label>{uiText("Звуковой эффект")}<input type="checkbox" checked={o.sound_effect}
                onChange={e => set({ sound_effect: e.target.checked, audio_playback: 'once' })}/></label>
              {field(uiText("Громкость, %"), 'volume', 0, 100)}
            </>}
            {tab === 'Настройки' && <>
              {choice(uiText("Поведение"), 'foreground', { false: uiText("Фон"), true: uiText("Передний план") })}
              {choice(uiText("Масштаб"), 'fit', { '': uiText("Как на панели"), ...shortScaling })}
              <p>{o.foreground ? uiText("Передний план заменит слайд.") : uiText("Фон останется под слайдом.")}
                {video && (o.foreground ? uiText(" Звук в зале.") : uiText(" Без звука."))}</p>
              {choice(uiText("Выравнивание"), 'align', { center: uiText("По центру"), left: uiText("Слева"), right: uiText("Справа"), top: uiText("Сверху"), bottom: uiText("Снизу") })}
              {!video && choice(uiText("Альфа-канал"), 'alpha', alpha)}
              {choice(uiText("Поворот"), 'rotation', { 0: '0°', 90: '90°', 180: '180°', 270: '270°' })}
              {field(uiText("Увеличение, ×"), 'zoom', 1, 4, 0.01)}
              {check(uiText("Отразить по горизонтали"), 'flip_x')}
              {check(uiText("Отразить по вертикали"), 'flip_y')}
            </>}
            {tab === 'Коррекция' && <MediaLooks options={o} set={set}/>}
            {tab === 'Воспроизведение' && audio && <>
              {timing}
              {field(uiText("Задержка, с"), 'delay', 0, 3600, .1)}
              {choice(uiText("По окончании"), 'audio_playback', o.sound_effect
                ? { once: audioPlayback.once, loop: audioPlayback.loop } : audioPlayback)}
              {field(uiText("Громкость, %"), 'volume', 0, 100)}
            </>}
            {tab === 'Воспроизведение' && !audio && <>
              {video ? <>
                {choice(uiText("Воспроизведение"), 'playback', { auto: uiText("По поведению"), ...playback, count: uiText("По числу показов"), time: uiText("По времени") })}
                {behavior === 'count' && field(uiText("Число показов"), 'count', 1, 999)}
                {behavior === 'time' && field(uiText("Время, с"), 'seconds', 0.1, 86400, 0.1)}
                {behavior !== 'once' && check(uiText("Петля с плавной стыковкой"), 'soft')}
                {behavior !== 'once' && o.soft && field(uiText("Плавная стыковка, мс"), 'soft_ms', 100, 10000)}
                {timing}
                {o.foreground && field(uiText("Громкость, %"), 'volume', 0, 100)}
              </> : field(uiText("Показ, с (0 — без ограничения)"), 'duration', 0, 86400, 0.1)}
              {field(uiText("Задержка, с"), 'delay', 0, 3600, 0.1)}
              {timed && (video || o.duration > 0) && choice(uiText("По окончании"), 'end', endings)}
              <label>{uiText("Следующая вставка")}<select aria-label={uiText("Следующая вставка")} value={follow} onChange={e => {
                setFollow(e.target.value)
                set({ ...(!video && e.target.value && !o.duration && { duration: 5 }),
                  ...(video && e.target.value && !timed && { playback: 'once' }) })
              }}>
                <option value="">{uiText("Нет")}</option><option value="next" disabled={!next?.file}>{uiText("Следующая по порядку")}</option>
                {rows.map((r, i) => r.key !== row.key && r.file &&
                  <option key={r.key} value={r.key}>{i + 1}. {r.name}</option>)}
              </select></label>
              {follow && <p>{uiText("Автосмена только в этом списке. Состав фиксируется при запуске.")}</p>}
            </>}
            </>}
          </section>
          </>}
        </>}
      </div>
      {(!valid || invalid || actions.failure) && <p role="alert">
        {!valid ? uiText("Проверьте значения полей и границы фрагмента.") : invalid || actions.failure}
      </p>}
      {cropDraft ? <footer key="crop">
                <button type="button" className="button" onClick={()=>setCropDraft([0,0,0,0])}>{uiText("Весь кадр")}</button>
                <button type="button" className="button" onClick={()=>setCropDraft(null)}>{uiText("Отмена")}</button>
                <button type="button" className="button primary" onClick={()=>{
                  set({crop:cropDraft.some(Boolean)?cropDraft:null})
                  setCropDraft(null)
                }}>{uiText("Готово")}</button>
      </footer> : <footer key="properties">
        {leaving ? <><span>{uiText("Сохранить правки?")}</span>
          <button type="button" className="button" disabled={busy} onClick={actions.close}>{uiText("Отбросить правки")}</button></> :
          !small && !gallery && <button type="button" className="button" onClick={() => {
            set({ ...defaults, markers:[], crop:null, blur:0, hue:0, invert:false, duration: video || audio ? o.duration : 0 }); setFollow('')
          }}>{uiText("Сбросить настройки")}</button>}
        <button type="button" className="button" disabled={busy} onClick={leave}>
          {leaving ? uiText("Продолжить правку") : uiText("Отмена")}</button>
        <button className={'button ' + (deleting ? 'cue-danger' : 'primary')} type="submit"
          disabled={busy || (!small && !gallery && !dirty) || !valid || !!invalid || !name.trim() || (!!replacement && !dimensions)}>{busy ? uiText("Сохранение…") : deleting ? uiText("Удалить") :
            leaving ? uiText("Сохранить и выйти") : uiText("Сохранить")}</button>
      </footer>}
    </form>
  </dialog>
}
