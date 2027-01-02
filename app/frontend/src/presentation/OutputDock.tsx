import { uiText } from '../i18n.ts'
import { showNow } from '../transport/showClock'
import { PanelBoundary } from '../recovery/PanelBoundary'
import { useOutputFade } from '../display/useOutputFade'
import { hiddenInObs, materialFor } from '../display/frame'
import { displayVerse } from '../display/verseLayout'
import { protectionHint, useProtected } from './serviceGuard'
import { MonitorControls, OutputWarning } from './MonitorControls'
import { useSlideAudio } from './useSlideAudio'
import { useOutputNames } from '../screens/OutputNames'
import type { ServiceStatus } from './serviceStatus'
import { VerseNavigator, verseMaterial } from '../scripture/VerseNavigator'
import { StageCanvas } from '../stage/StageCanvas'
import { Destinations } from '../screens/Destinations'
import { CircleX, ArrowDown, ArrowUp, CopyPlus, Layers3, Monitor, Pencil, SquareDashed, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { sampleTicker } from '../display/SlideTicker'
import { LiveSurface } from '../display/LiveSurface'
import { SpeechPanels } from './SpeechPanels'
import type { SettingsHost } from '../settings/SettingsDialog'
import { VerseDesigner, type DesignerProps } from '../scripture/templates/VerseDesigner'
import { DockNavigation, useDockLayout } from './DockNavigation'
import type { Verse } from '../protocol'
import { AudioMeter } from '../media/AudioMeter'
import { AudioPlayer, EffectStatus } from '../media/AudioPlayer'
import { usePlanPlayback } from './PlanPlayback'
import { AudioDock } from '../media/AudioDock'
import { MediaBackdrop } from '../media/MediaBackdrop'
import { hallLive } from '../media/ProgramSound'
import { MediaTransport } from '../media/MediaTransport'
import { surfaces } from '../protocol'
import type { Command, Material, Slide, State, Surface } from '../protocol'
import { ShowGraphics } from '../display/ShowGraphics'
import { StagePanel } from './StagePanel'
import { LayerRail, timerDestinations } from './LayerRail'
import { TimerPanel } from './TimerPanel'
import { PropPanel } from '../props/PropPanel'
import { MacroPanel, NotePanel } from './ShowControls'
import './show-dock.css'
import { PaneSplit } from './PaneSplit'
import { ShowBar } from './ShowBar'
import { AutoStatus } from './AutoSwitch'
import type { ShowStep } from './useShowStep'
import type { SystemKeys } from './useSystemKeys'

export type MonitorMode = 'program' | 'draft' | 'live'
export type DockPane = 'songs' | 'show' | 'audio' | 'outputs' | 'layers' | 'media' | 'voice' | 'stage' | 'messages' | 'props' | 'timers' | 'macros'

interface Props {
  step: ShowStep
  systemKeys?: SystemKeys
  songs: import('./songDesk').SongDesk
  status: ServiceStatus
  onStatus: (status: ServiceStatus) => void
  preferences?: SettingsHost
  error: string
  state: State
  enabled: boolean
  targets: Surface[]
  slide?: Slide
  prepared: Material | null
  studioRequest?: { route?: string }
  onStudioOpen: () => void
  pane: DockPane
  onPane: (pane: DockPane) => void
  command: (payload: Command) => Promise<boolean>
  toggleOutput: (action: 'black' | 'freeze') => void
  clearToLogo: () => void
  logo: boolean
  logoKeySlide?: string
  monitorTarget: string
  selectTarget: (id: string) => void
  monitorMode: MonitorMode
  onMonitorMode: (mode: MonitorMode) => void
  onScreen: (surface: Surface) => void
  onOpen?: (surface: Surface) => void
  onVerse: (verse: Verse) => void
  onEdit: (slide: Slide) => void
  onClearPreview: () => void
  onNotice: (message: string) => void
}

export function OutputDock({ step, systemKeys, songs, status, onStatus, preferences, studioRequest, onStudioOpen, error, state, enabled, targets, slide, prepared, pane, onPane, command, toggleOutput, clearToLogo, logo, logoKeySlide, monitorMode, monitorTarget, selectTarget, onMonitorMode, onScreen, onOpen, onVerse, onEdit, onClearPreview, onNotice }: Props) {
  const locked = useProtected()
  const monitorMenu = useRef<HTMLDivElement>(null)
  const navigation = useDockLayout()
  const chosenStage = state.stages?.find(s => s.id === monitorTarget)
  const monitored = surfaces.find(id => id === monitorTarget) ?? 'stage'
  const extra = chosenStage
  const screen = extra?.output
  const names = useOutputNames()
  const screenName = extra?.name ?? names[monitored]
  const activeScreens = [...targets.map(t => state.outputs[t]), ...(state.stages ?? []).filter(s => state.armed && s.output.enabled).map(s => s.output)]
  useEffect(() => {
    if (pane === 'stage') selectTarget('stage')
  }, [pane, selectTarget])
  const [video, setVideo] = useState<{ id: string; seconds: number } | null>(null)
  const { queue, transport, setTransport, musicState, setMusicState, audio, setAudio } = usePlanPlayback()
  const { track } = queue
  useSlideAudio(state.slide_audio,queue,setTransport,onNotice,stopMusic)
  const musicPlaying = musicState === 'playing'
  const audioPlaying = musicPlaying || musicState === 'starting' || !!queue.pending || queue.effects.length > 0
  const program = state.program
  const preview = monitorMode !== 'live'
  const draft = monitorMode === 'draft'
  const activeOutput = screen ?? state.outputs[monitored]
  const showing = state.armed && activeOutput.enabled && !activeOutput.black
  const draftVerse = !slide && prepared?.kind === 'scripture' ? prepared : null
  const source = draft ? (draftVerse ? {...draftVerse, verse_templates:state.verse_templates} : prepared) : preview ? program.overlay ?? program.base
    : !showing ? null : activeOutput.frozen ? activeOutput.held : activeOutput.overlay ?? activeOutput.base
  const outputLayers = preview ? screen ? { ...screen.layers!, stage_note: program.layers?.stage_note ?? '' } : program.layers
    : !showing ? undefined : activeOutput.frozen ? activeOutput.held_layers : activeOutput.layers
  const [sampleStart] = useState(showNow)
  const [automatic, setAutomatic] = useState<ComponentProps<typeof AutoStatus>>()
  const layers = draft && outputLayers ? { ...outputLayers,
    slide_ticker:source?.view?.ticker ? sampleTicker(source,source.view.ticker,sampleStart) : undefined } : outputLayers
  const stageMode = monitored === 'stage' ? layers?.stage_mode : undefined
  const template = monitored === 'stage' && layers?.template
  const view = source?.view
  const live = materialFor(monitored, source, layers)
  const cue = preview ? program.media : !showing ? null : activeOutput.frozen ? activeOutput.held_media : activeOutput.media
  const media = template || (monitored === 'audience' && view?.audience === 'slide') || stageMode === 'lyrics' || stageMode === 'timer' ||
    hiddenInObs(state, monitored, cue) ? null : cue
  const scope = draft || template || (!preview && activeOutput.black) ? null : [state.epoch, monitorTarget, monitorMode].join('/')
  const fade = useOutputFade(scope, live, media)
  const hall = state.outputs.audience
  const videoSoundOff = !preview && monitored !== 'audience' ? uiText("Звук роликов доступен в зале") :
    !hallLive(state) ? undefined : hall.black ? uiText("Зал затемнён, звука нет") :
    (hall.frozen ? hall.held_media : hall.media)?.asset.id !== media?.asset.id ? uiText("В зале другой материал") : undefined
  const useMusic = Boolean(track && (transport === 'audio' || media?.asset.kind !== 'video'))
  const showMusic = useMusic || (pane === 'audio' && media?.asset.kind !== 'video')
  const hasTransport = showMusic || media?.asset.kind === 'video'
  const controls = { state, enabled, command }
  const designer: DesignerProps = {
    templates:state.verse_templates, media:program.media, initial:monitored, enabled, error,
    verse:draftVerse ?? (program.overlay?.kind === 'scripture' ? program.overlay : null),
    save:templates => command({action:'save_verse_templates', templates}),
  }
  const liveNext = activeOutput.frozen ? activeOutput.held_next : activeOutput.base_next
  const index = state.plan.findIndex((item) => item.id === slide?.id)
  const canDismiss = Boolean(program.overlay)
  const canPublish = Boolean(prepared && enabled && !slide?.disabled)
  const props = program.layers?.props ?? []
  const timerTargets = timerDestinations(state)
  const activeLayers = [audioPlaying, program.base, program.overlay, program.media, program.layers?.prop, ...props,
    program.layers?.message, program.layers?.stage_note, timerTargets.length, ...[program, ...(state.stages ?? []).map(s => s.output)]
      .map(o => o.layers?.template && !o.layers.hidden && o.layers.template.blocks.some(b => b.source === 'clock' || b.source === 'text'))].filter(Boolean).length

  function stopMusic() {
    queue.stopEffects()
    setMusicState('stopped')
    if (audio) {
      audio.pause()
      audio.currentTime = track?.asset.options?.start ?? 0
    }
  }

  async function clearAll() {
    if (!enabled || !activeLayers || !await command({ action: 'clear', targets: 'program' })) return
    stopMusic()
    onClearPreview()
    onMonitorMode('program')
  }

  async function showVerse(verse: Verse) {
    const material = verseMaterial(verse, true)
    if (!enabled || !await command({ action: 'overlay', targets: 'program', material })) return false
    // A program update can arrive over WebSocket before the HTTP acknowledgement.
    // Only explicit preview actions create a draft. Navigation never writes one.
    if (!slide && prepared?.reference === material.reference && prepared?.translation === material.translation &&
      prepared?.text === material.text) onClearPreview()
    onMonitorMode('program')
    return true
  }

  async function publish() {
    if (!enabled || !prepared) return
    const done = slide ? await command({ action: 'publish', targets: 'program', slide_id: slide.id })
      : await command({ action: 'overlay', targets: 'program', material: prepared })
    if (done) onMonitorMode('program')
  }

  async function clearLayer(action: 'clear_slide' | 'background' | 'dismiss') {
    const done = await command(action === 'background' ? { action, targets: 'program', asset_id: null }
      : { action, targets: 'program' })
    if (done) {
      if (action === 'dismiss') onClearPreview()
      onMonitorMode('program')
    }
  }

  // Кадр с рядом слоёв, строка выхода и полоса показа. Каждому включённому режиму голоса нужна ещё строка.
  const voiceModes = automatic ? [automatic.song, automatic.verse].filter(mode => mode.on).length : 0
  const monitorHeight = 270 + voiceModes * 26 + (voiceModes ? 4 : 0)

  return (
    <aside className="output-dock" id="presentation-output-dock" aria-label={uiText("Пульт вывода")}>
      <PaneSplit id="output-preview" className="output-preview-split" label={uiText("Высота монитора выхода")}
        preferredRest={pane === 'voice' ? (hasTransport ? 570 : 480)
          : pane === 'songs' ? (hasTransport ? 510 : 420) : undefined}
        defaultSize={Math.min(516, Math.max(monitorHeight, Math.round(innerHeight * .42) - 64))} minFirst={monitorHeight} minRest={216} first={<section className="monitor live-monitor" aria-label={uiText("Состояние выхода")}>
        <div className="monitor-and-tools" data-multiple={activeLayers > 1}><div className="monitor-well" onContextMenu={event => {
          event.preventDefault()
          monitorMenu.current?.showPopover()
        }}>
        <div className={'screen live-screen monitor-' + monitored + fade.classes} style={fade.style}>
          <PanelBoundary resetKey={state.revision + monitorMode + monitorTarget}>
          {template ? <StageCanvas layout={template} material={live} layers={layers}
            next={draft ? state.plan.slice(index+1).find(s => !s.disabled) : preview ? program.base_next : liveNext}/> : <>
          {fade.media && <MediaBackdrop cue={fade.media} leaving={fade.leavingMedia} onDuration={(id, seconds) => {
            if (Number.isFinite(seconds) && seconds > 0) setVideo({ id, seconds })
          }} />}
          {fade.material ? <LiveSurface key={monitored} leaving={fade.leavingSlide} held={!preview && activeOutput.frozen} surface={monitored} material={fade.material} layers={layers} next={layers?.stage_next === false ? null : draft ? (slide ? state.plan.slice(index+1).find(s => !s.disabled) : undefined)
            : preview ? program.base_next : liveNext} /> : !fade.media && !layers?.timers?.[monitored] && !(monitored === 'stage' ? layers?.stage_note : layers?.prop || layers?.message || layers?.props?.some(c => c.prop.targets.includes(monitored))) && <div className="empty-screen"><Monitor size={26} /><span>{
            stageMode === 'timer' ? uiText("Выберите таймер сцены") : preview ? uiText("Выберите слайд или фон") : (!state.armed || !activeOutput.enabled) ? uiText("Выход выключен") : activeOutput.black ? uiText("Экран затемнён") : uiText("Выход пуст")
          }</span></div>}
          <AudioMeter audio={audio} playing={musicPlaying} />
          <ShowGraphics surface={monitored} layers={layers} />
          </>}
          </PanelBoundary>
        </div>
        {songs.connected && <OutputWarning outputs={activeScreens} enabled={enabled} toggle={toggleOutput}/>}
        </div>
        {activeLayers > 1 && <button className="clear-program" type="button" title={uiText("Снять все слои и остановить музыку")}
          aria-label={uiText("Снять все слои")} aria-description={uiText("Остановит и музыку")} disabled={!enabled} onClick={() => void clearAll()}><CircleX size={16}/></button>}
        <LayerRail {...controls} hidden={navigation.layout.hidden} timerTargets={timerTargets}
          playing={audioPlaying} stopMusic={stopMusic} clearLayer={clearLayer} openTimers={() => onPane('timers')}/>
        </div>
        <MonitorControls menuRef={monitorMenu} verseControls={pane === 'voice' && !!draftVerse}
          state={state} mode={monitorMode} selectMode={onMonitorMode} slide={slide}
          connected={songs.connected} enabled={enabled} output={activeOutput} target={extra?.id ?? monitored}
          selectTarget={selectTarget} material={live} source={source} prepared={prepared}
          mediaName={media?.asset.name} layers={layers}
          canPublish={canPublish} publish={publish} active={activeScreens} toggle={toggleOutput}
          clearToLogo={clearToLogo} logo={logo} logoKeySlide={logoKeySlide}
          clearHall={() => void command({ action: 'clear_slide', targets: ['audience'] })}/>
        <ShowBar step={step} keys={systemKeys} enabled={enabled}/>
        {automatic && <AutoStatus {...automatic}/>}

      </section>} rest={<div className="output-tools" data-view={navigation.view}>
        <div className="transport-strip" hidden={!hasTransport && !queue.effects.length}>
        {media?.asset.kind === 'video' && <MediaTransport compact={navigation.view === 'side'} key={media.asset.id + ':' + (preview ? 'program' : monitorTarget)}
          cue={media} duration={video?.id === media.asset.id ? video.seconds : 0}
          enabled={enabled && (preview || (!extra && !activeOutput.frozen))}
          music={track ? musicState : undefined} useMusic={useMusic} select={setTransport}
          destination={preview ? uiText("Программа") : screenName}
          unavailable={!songs.connected ? uiText("Нет связи") : !preview && activeOutput.frozen ? uiText("Удержание") :
            !preview && extra ? uiText("Только просмотр") : undefined}
          soundOff={videoSoundOff}
          onSeek={position => void command({action:'media_seek', targets:preview ? 'program' : [monitored],
            asset_id:media.asset.id, position_ms:Math.round(position*1000)})}
          onOperation={operation => void command({ action:'media_transport', targets:preview ? 'program' : [monitored],
            asset_id:media.asset.id, operation })}/>}
        {(showMusic || track) && <div hidden={!showMusic}><AudioPlayer compact={navigation.view === 'side'} key={track ? 'music' : 'idle'} cue={track} state={musicState}
          onEnded={() => { if (track) queue.ended(track) }}
          onStop={stopMusic} onElement={setAudio} onState={setMusicState}/></div>}
        {pane !== 'audio' && <EffectStatus queue={queue}/>}
        </div>
        <div className="dock-work">
        <DockNavigation {...navigation} pane={pane} status={status} playing={audioPlaying}
          timers={songs.connected ? state.timers ?? [] : []} choose={id => {
            onPane(id)
            if (id === 'stage') selectTarget('stage')
          }}/>
        <div className="dock-content">
        <PanelBoundary resetKey={pane + state.revision}>
        <div hidden={pane !== 'show' && pane !== 'voice'}>
          <VerseNavigator current={program.overlay?.kind === 'scripture' ? program.overlay : null}
            enabled={enabled} template={state.verse_templates.audience} onShow={showVerse} onDismiss={() => void clearLayer('dismiss')}/>
        </div>
        {pane === 'macros' && <MacroPanel {...controls}/>}
        {pane === 'timers' && <TimerPanel {...controls} cards={navigation.view === 'side'}/>}
        {pane === 'props' && <PropPanel {...controls} error={error}/>}
        {pane === 'stage' && <StagePanel {...controls} studioRequest={studioRequest} onStudioOpen={onStudioOpen} error={error} extra={chosenStage} select={id => {
          selectTarget(id || 'stage')
        }} toggle={() => onScreen('stage')} onOpen={onOpen && (() => onOpen('stage'))}/>}
        {pane === 'messages' && <NotePanel {...controls} stage={false}/>}
      <div id="output-show" className="output-show" hidden={pane !== 'show'}>
      <div className="show-controls-area">
      <section className="prepared-panel" aria-label={uiText("Предпросмотр")}>
          <div className="monitor-heading">
            <h3><Layers3 size={16} />{uiText(" Подготовлено")}</h3>
            {draftVerse && <VerseDesigner {...designer}/>}
            {slide && <div className="mini-controls">
              <button className="icon-button" type="button" disabled={!enabled || index < 1} aria-label={uiText("Передвинуть слайд вверх")}
                onClick={() => void command({ action: 'move', slide_id: slide.id, direction: -1 })}><ArrowUp size={15} /></button>
              <button className="icon-button" type="button" disabled={!enabled || index >= state.plan.length - 1} aria-label={uiText("Передвинуть слайд вниз")}
                onClick={() => void command({ action: 'move', slide_id: slide.id, direction: 1 })}><ArrowDown size={15} /></button>
              <button className="icon-button" type="button" disabled={!enabled} aria-label={uiText("Редактировать слайд")} title={uiText("Редактировать (F2)")} onClick={() => onEdit(slide)}><Pencil size={15} /></button>
              <button className="icon-button" type="button" disabled={!enabled} aria-label={uiText("Дублировать слайд")} title={uiText("Дублировать слайд")}
                onClick={() => void command({ action: 'duplicate', slide_id: slide.id })}><CopyPlus size={15} /></button>
              <button className="icon-button" type="button" disabled={!enabled || locked} aria-label={uiText("Удалить слайд")} title={locked ? protectionHint : undefined}
                onClick={() => { if (window.confirm(uiText("Удалить выбранный слайд из плана?"))) void command({ action: 'remove', slide_id: slide.id }) }}><Trash2 size={15} /></button>
            </div>}
            {prepared && !slide && <button className="icon-button" type="button" aria-label={uiText("Закрыть предпросмотр стиха")} onClick={onClearPreview}><X size={15} /></button>}
          </div>
          <div className="prepared-copy"><strong>{prepared?.title ?? uiText("Выберите материал")}</strong>
            <p>{prepared?.kind === 'scripture' ? displayVerse(prepared).text : prepared?.text}</p></div>
      </section>

      <section className="actions" aria-label={uiText("Команды показа")}>
        <div className="safety">
          <button className="button" type="button" disabled={!enabled || !canDismiss}
            onClick={() => void clearLayer('dismiss')}><Layers3 size={16} />{uiText(" Снять слой")}</button>
          <button className="button" type="button" disabled={!enabled || !activeLayers}
            onClick={() => void clearAll()}><SquareDashed size={16} />{uiText(" Очистить")}</button>
        </div>
      </section>
      </div></div>
      <div id="output-outputs" hidden={pane !== 'outputs'}>
      <Destinations {...controls} targets={targets} onScreen={onScreen} onOpen={onOpen} onNotice={onNotice}/>
      </div>
      <section className="layer-settings" id="output-layers" hidden={pane !== 'layers'}>
        <h3>{uiText("Слои · ")}{screenName}</h3>
        <dl><dt>{uiText("Материал")}</dt><dd>{activeOutput.base?.title ?? uiText("Нет")}</dd>
          <dt>{uiText("Стих")}</dt><dd>{activeOutput.overlay?.reference ?? uiText("Нет")}</dd>
          <dt>{uiText("Фон")}</dt><dd>{activeOutput.media?.asset.name ?? uiText("Нет")}</dd></dl>
        <button className="button" type="button" disabled={!enabled || Boolean(extra) || !activeOutput.overlay}
          onClick={() => void command({ action: 'dismiss', targets: [monitored] })}>{uiText("Снять стих")}</button>
        <button className="button" type="button" disabled={!enabled || Boolean(extra) || !activeOutput.media}
          onClick={() => void command({ action: 'background', asset_id: null, targets: [monitored] })}>{uiText("Снять фон")}</button>
      </section>
      <section className="layer-settings" id="output-media" hidden={pane !== 'media'}>
        <h3>{uiText("Фон и видео · ")}{draft ? uiText("Подготовка") : preview ? uiText("Программа") : screenName}</h3>
        <p>{media?.asset.name ?? uiText("Фон на выходе отсутствует")}</p>
        {media && <p>{media.fit === 'blur' ? uiText("Вписать с размытым фоном") : media.fit === 'cover' ? uiText("Заполнить экран") : uiText("Вписать в экран")}</p>}
        <button className="button" type="button" disabled={!enabled || Boolean(extra && !preview) || !media}
          onClick={() => void command({ action: 'background', targets: preview ? 'program' : [monitored], asset_id: null })}>{uiText("Снять фон")}</button>
      </section>
      </PanelBoundary>
      <PanelBoundary><SpeechPanels songs={songs} onAutomatic={setAutomatic} showNamed={verse => command({ action:'overlay', targets:'program', material:verseMaterial(verse, true) })} onStatus={onStatus} preferences={preferences}
        scripture={{ visible:pane === 'voice', current:program.overlay, enabled, prepared:draftVerse, designer,
          onPreview:onVerse, onShow:showVerse, onCancel:() => { onClearPreview(); onMonitorMode('program') } }}/></PanelBoundary>
      {queue.players}
      <PanelBoundary resetKey={pane}><AudioDock split={navigation.view === 'side'} visible={pane === 'audio'} queue={queue} musicState={musicState}
        stopMusic={audioPlaying ? stopMusic : undefined} onSelect={(view, rows) => {
        queue.play(view, rows)
        if (!rows[0]?.file?.options?.sound_effect) setTransport('audio')
      }} /></PanelBoundary>
      </div></div></div>} />
    </aside>
  )
}
