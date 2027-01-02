import { uiText } from '../i18n.ts'
import { BibleSession } from '../bible/BibleSession'
import { BibleWorkspace } from '../bible/BibleWorkspace'
import { withPair } from './languages/types'
import { refreshLanguages } from './languages/layout'
import { currentInProgram, mediaDestinations } from '../display/frame'
import { useCompactNames } from '../screens/OutputNames'
import { operatorId } from './useSlideAudio'
import { alignForSave } from '../display/textRuns'
import { QuickSlide } from './editor/QuickSlide'
import type { SlideAction } from './SlideMenu'
import { QuickOutputs } from './QuickOutputs'
import type { ServiceStatus } from './serviceStatus'
import { verseMaterial } from '../scripture/VerseNavigator'
import { ScreenSettings } from '../settings/ScreenSettings'
import type { PageId } from '../settings/catalog'
import { ScreenSetup } from '../screens/ScreenSetup'
import { usePlaybackErrors } from '../settings/usePlayback'
import { useScreenRouting } from '../screens/useScreenRouting'
import { stageHost } from './StageMonitors'
import { ConsoleHeader } from '../ConsoleHeader'
import { StartingConsole } from '../Identity'
import { useEffect, useRef, useState } from 'react'
import { MediaShelf } from '../media/MediaShelf'
import { QuickFind } from './find/QuickFind'
import { surfaceNames, surfaces } from '../protocol'
import type { Command, Material, Slide, State, Surface, Verse } from '../protocol'
import { EditorWrite } from '../transport/editorWrite'
import { sendCommand } from '../transport/http'
import { useFeed } from '../transport/useFeed'
import { DeskLayout } from './DeskLayout'
import { DeskProfiles, useDeskProfiles } from './deskProfiles'
import { blockedInService, protectionHint, ServiceMode, useServiceMode } from './serviceGuard'
import { LibraryRail } from './LibraryRail'
import type { RailTab } from './LibraryRail'
import { prepareSong, type SongDesk, type SongHint } from './songDesk'
import { useSongHistory } from './useSongHistory'
import { keyName } from './showKeyChoice'
import { useShowKeys } from './showKeys'
import { useShowStep } from './useShowStep'
import { useSystemKeys } from './useSystemKeys'
import { useDeskEdits } from './useDeskEdits'
import { QuickFormat } from './editor/QuickFormat'
import { OperatorBar } from './OperatorBar'
import { OutputDock } from './OutputDock'
import type { DockPane, MonitorMode } from './OutputDock'
import { SlideDeck } from './SlideDeck'
import { PlanPlayback } from './PlanPlayback'
import { EditorSession } from './editor/EditorSession'
import { useStartup } from './useStartup'
import { PanelBoundary } from '../recovery/PanelBoundary'

export function PresentationConsole() {
  const { snapshot: state, connected, accept } = useFeed<State>('/ws')
  const [songHint, setSongHint] = useState<SongHint>()
  const [reveal, revealMatches] = useState(0)
  const [selected, setSelected] = useState('')
  const [themes, showThemes] = useState(false)
  const [panel, setPanel] = useState<RailTab>('plans')
  const [catalogCollapsed, setCatalogCollapsed] = useState(false)
  const [status, setStatus] = useState<ServiceStatus>({ voice: 'idle' })
  const [overlay, setOverlay] = useState<Material | null>(null)
  const targets = surfaces.filter((name) => state?.armed && state.outputs[name].enabled !== false)
  const [monitorTarget, setMonitorTarget] = useState('audience')
  const [monitorMode, setMonitorMode] = useState<MonitorMode>('program')
  const [editor, setEditor] = useState<Slide | null | undefined>(undefined)
  const [action, setAction] = useState<SlideAction | 'format'>()
  const [startSong, setStartSong] = useState(false)
  const editorWrite = useRef(new EditorWrite())
  const editorLibrary = useRef('')
  const editorPresentation = useRef<string | undefined>(undefined)
  const desk = useDeskProfiles()
  const service = useServiceMode()
  const compactNames = useCompactNames()
  const { mediaOpen, libraryOpen } = desk.current
  const [dockPane, setDockPane] = useState<DockPane>('audio')
  const [pending, setPending] = useState<Command['action'] | null>(null)
  const [message, setMessage] = useState('')
  const [settings, showSettings] = useState<PageId | false>(false)
  const [finding, find] = useState(false)
  usePlaybackErrors(setMessage)
  const sending = useRef(false)
  const { displays, physical, setup, configure, openScreens, openLayouts, available, warning, studioRequest, requestStudio }
    = useScreenRouting(state, connected, targets, setMessage, setDockPane, service.active)

  function prepareVerse(verse: Verse) {
    setMonitorMode('draft')
    setOverlay(verseMaterial(verse, true))
  }

  const slide = state?.plan.find((item) => item.id === selected) ?? state?.plan[0]
  const preparedPair = state?.library?.items.find(i=>i.id===state.library?.item_id)?.song_pair
  const prepared = overlay ?? (slide && preparedPair ? withPair(slide,preparedPair) : slide) ?? null
  const enabled = connected && !pending
  const edits = useDeskEdits(state,enabled,command,setMessage)
  // Слайды, назначенные до запрета новых клавиш L, сохраняют приоритет над логотипом.
  const logoKeySlide = state?.plan.find(s => !s.disabled && s.hotkey === 'L')
  useStartup(state, enabled, physical, displays, service, command, setMessage)

  async function command(payload: Command, onApplied?: (slide: Slide | undefined, next: State) => void, undo=false): Promise<boolean> {
    if (!state || !connected || sending.current) return false
    if (service.active && blockedInService(payload, state)) {
      setMessage(payload.action === 'save_deck'
        ? uiText("Режим служения защищает от удаления слайдов. Верните удалённые слайды перед сохранением.")
        : protectionHint)
      return false
    }
    if (!available(payload)) return false
    edits.capture()
    sending.current = true
    setPending(payload.action)
    setMessage('')
    try {
      const next = payload.action === 'add' || payload.action === 'edit' || payload.action === 'save_deck'
        ? await editorWrite.current.send(state, payload.action === 'save_deck'
          ? {...payload, slides:await refreshLanguages(payload.slides)} : payload)
        : await sendCommand(state, payload.action === 'publish' ? { ...payload, owner:operatorId } : payload)
      accept(next)
      if (!undo) edits.record(payload,next)
      if (payload.action === 'editor_take' || payload.action === 'editor_clear' || payload.action === 'editor_stop_clear') {
        setMonitorTarget(payload.surface)
        setMonitorMode('live')
      }
      const newSlide = payload.action === 'add' ? next.plan.at(-1)
        : payload.action === 'duplicate' ? next.plan[next.plan.findIndex((item) => item.id === payload.slide_id) + 1]
        : payload.action === 'edit' ? next.plan.find((item) => item.id === payload.slide_id) : undefined
      if (newSlide) {
        setSelected(newSlide.id)
        setOverlay(null)
      }
      onApplied?.(newSlide, next)
      return true
    } catch (error) {
      setMessage((error as Error).message)
      return false
    } finally {
      sending.current = false
      setPending(null)
    }
  }

  function toggleOutput(action: 'black' | 'freeze') {
    if (!state?.armed) return
    const outputs = [...targets.map(t => state.outputs[t]), ...(state.stages ?? []).map(s => s.output).filter(o => o.enabled)]
    if (outputs.length) void command({ action, targets, include_stages: true,
      value: !outputs.every(output => output[action === 'black' ? 'black' : 'frozen']) })
  }

  function clearToLogo() {
    if (enabled) void command({ action: 'clear_to_logo' })
  }

  function openEditor(item: Slide | null, song = false, mode?: SlideAction | 'format') {
    if (!item && (state?.plan.length ?? 0) >= 300) return
    setAction(mode)
    setStartSong(song)
    setMessage('')
    editorLibrary.current = state?.library_id ?? ''
    editorWrite.current = new EditorWrite()
    editorPresentation.current = state?.library?.presentation_id ?? undefined
    setEditor(item)
  }

  function editOpenedSong(next: State, edit?: boolean | 'reflow', start?: string) {
    if (!edit || !next.plan.length) return
    openEditor(next.plan.find(item => item.id === start) ?? next.plan[0], false, edit === 'reflow' ? 'reflow' : undefined)
    editorPresentation.current = next.library?.presentation_id ?? undefined
  }

  async function saveDeck(before: Slide[], slides: Slide[], active: string) {
    const presentation_id = editorPresentation.current
    if (!presentation_id || state?.library_id !== editorLibrary.current || state?.library?.presentation_id !== presentation_id) {
      setMessage(uiText("Открыта другая презентация. Вернитесь к исходной перед сохранением."))
      return null
    }
    let saved: Slide[] | null = null
    await command({ action: 'save_deck', presentation_id, before, slides: slides.map(alignForSave) }, (_, next) => {
      saved = next.plan
      setSelected(active)
      setOverlay(null)
    })
    return saved
  }

  const [bible, setBible] = useState(false)
  const [address, setAddress] = useState<{verse?:Verse; query?:string}>()
  function focusBible() {
    if (bible) {
      setAddress(undefined)
      if (overlay?.kind === 'scripture') setOverlay(null)
    }
    setBible(!bible)
  }

  function focusSlideSearch() {
    document.getElementById('find-slide')?.focus()
  }

  useEffect(() => {
    function open(event:KeyboardEvent) {
      if (!event.ctrlKey || event.code !== 'KeyF' || event.altKey || event.shiftKey ||
        editor !== undefined || !state?.library || document.querySelector('dialog[open]')) return
      event.preventDefault()
      event.stopPropagation()
      if (!event.repeat) find(true)
    }
    window.addEventListener('keydown', open, true)
    return () => window.removeEventListener('keydown', open, true)
  }, [editor, !!state?.library])

  function toggleShelf(visible: boolean) {
    desk.update({ mediaOpen: visible })
    if (!visible) document.querySelector<HTMLButtonElement>('.operator-bar [aria-controls="media-shelf"]')?.focus()
  }

  function placeSlide(slide_id: string, anchor: string, after: boolean) {
    void command({ action: 'place_slide', slide_id, anchor, after })
  }

  function prepareSlide(id: string) {
    setMonitorMode('draft')
    setSelected(id)
    setOverlay(null)
  }

  const windows = useRef<Partial<Record<Surface, Window>>>({})
  function toggleScreen(surface: Surface) {
    const value = !targets.includes(surface)
    void command({ action: 'screen', surface, value })
    if (value && !stageHost && surface !== 'obs') openScreen(surface)
  }

  // В обычном браузере у выхода одно окно, откуда бы его ни открыли.
  function openScreen(surface: Surface) {
    const address = '/display/' + surface
    const saved = windows.current[surface]
    if (saved && !saved.closed) { saved.focus(); return }
    const popup = window.open('', 'efir-' + surface, 'popup,width=1280,height=720')
    if (!popup) {
      setMessage(uiText("Браузер заблокировал окно. Откройте ") + new URL(address, location.href).href)
      return
    }
    windows.current[surface] = popup
    if (popup.location.href === 'about:blank') {
      popup.location.replace(address)
      setMessage(uiText("Перетащите это окно на проектор и нажмите F11."))
    }
    popup.focus()
  }

  const history = useSongHistory(state, enabled, command,
    { slide:slide?.id ?? '', overlay, monitor:monitorMode }, setSelected, setOverlay, setMonitorMode)

  // После автоперехода продолжаем навигацию от нового кадра, если оператор не готовит другой.
  const following = useRef<{ from?: string | null; to?: string } | null>(null)
  useEffect(() => {
    const previous = following.current
    const current = state?.program.base_id
    if (current && previous?.to === current && monitorMode === 'program') {
      setSelected(id => id === previous.from ? current : id)
    }
    following.current = state?.advance_ms ? { from:current, to:state.program.base_next?.id } : null
  }, [state?.program.base_id, state?.program.base_next?.id, state?.advance_ms, monitorMode])

  function takeSlide(id: string) {
    setSelected(id)
    setOverlay(null)
    setMonitorMode('program')
    void command({ action:'publish', slide_id:id, targets:'program' })
  }

  function showVerse(verse: Verse) {
    return command({ action:'overlay', targets:'program', material:verseMaterial(verse,true) }, () => {
      setOverlay(null)
      setMonitorMode('program')
    })
  }

  function followShow(next: State) {
    setOverlay(null)
    setMonitorMode('program')
    history.follow(next)
  }

  const step = useShowStep({ state, enabled, slide, overlay, monitor:monitorMode, command, showVerse, onShown:followShow })
  useShowKeys(step, editor === undefined, enabled, connected)
  const systemKeys = useSystemKeys(editor === undefined && !!state?.armed)
  const busyKeys = systemKeys?.busy.map(keyName).join(uiText(" и "))
  useEffect(() => {
    if (busyKeys) setMessage(uiText("Другая программа заняла ") + busyKeys + uiText(". Закройте её или назначьте другую клавишу: Настройки → Общее. В пульте листайте пробелом и стрелками."))
  }, [busyKeys])

  useEffect(() => {
    const host = (window as Window & { chrome?: { webview?: EventTarget } }).chrome?.webview
    function handleMenu(event: Event) {
      const action = (event as MessageEvent<string>).data
      if (editor !== undefined || !state || typeof action !== 'string' || document.querySelector('dialog[open]')) return
      if (action === 'settings') { showSettings('general'); return }
      const panes = ['audio','stage','timers','messages','props','macros','show','voice'] as const
      const pane = panes.find(p => p === action)
      if (action === 'screens') {
        if (service.active) openScreens()
        else showSettings('screens')
        return
      }
      if (action === 'stage-layouts') { openLayouts(); return }
      if (pane) { setDockPane(pane); return }
      if (action === 'import-audio' || action === 'import-media') {
        if (action === 'import-audio') setDockPane('audio')
        else toggleShelf(true)
        return
      }
      if (action === 'media') { toggleShelf(true); return }
      if (action === 'search') { if (bible) focusBible(); requestAnimationFrame(focusSlideSearch); return }
      if (action === 'bible') { focusBible(); return }
      if (action === 'stop-audio') { document.getElementById('stop-music')?.click(); return }
      if (!enabled) return
      if (action === 'audience' || action === 'stage-output') { toggleScreen(action === 'audience' ? 'audience' : 'stage'); return }
      if (!bible && action === 'add' && state.library?.presentation_id) openEditor(null)
      if (!bible && action === 'edit' && slide && !overlay) openEditor(slide)
      if (!bible && action === 'duplicate' && slide) void command({action:'duplicate',slide_id:slide.id})
      if (!bible && action === 'delete' && slide) {
        if (service.active) setMessage(protectionHint)
        else if (confirm(uiText("Удалить выбранный слайд?"))) void command({action:'remove', slide_id:slide.id})
      }
      if (action === 'next' || action === 'previous') step[action]?.run()
      if (action === 'clear_slide' || action === 'dismiss') void command({action, targets:'program'})
      if (action === 'clear_media') void command({ action:'background', asset_id:null, targets:'program' })
      if (action === 'clear_logo') clearToLogo()
      if (action === 'clear_prop') void command({ action:'show_prop', asset_id:null })
      if (action === 'clear_message') void command({ action:'show_note',layer:'message',text:'' })
    }
    host?.addEventListener('message',handleMenu)
    return () => host?.removeEventListener('message',handleMenu)
  })
  useEffect(() => {
    function shortcuts(event: KeyboardEvent) {
      if (event.defaultPrevented) return
      if (document.querySelector('dialog[open]')) return
      if (editor === undefined && history.shortcut(event)) return
      if (event.ctrlKey && event.code === 'Comma' && editor === undefined) {
        event.preventDefault()
        showSettings('general')
        return
      }
      if (stageHost && event.ctrlKey && !event.shiftKey && editor === undefined &&
          (event.altKey ? event.code === 'Digit1' : ['Digit1','Digit2','Digit4'].includes(event.code))) {
        event.preventDefault()
        if (event.repeat) return
        if (event.altKey) openScreens()
        else if (event.code === 'Digit4') openLayouts()
        else if (enabled) toggleScreen(event.code === 'Digit1' ? 'audience' : 'stage')
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK' && editor === undefined) {
        event.preventDefault()
        if (!event.repeat) focusBible()
        return
      }
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey ||
          editor !== undefined || (event.target instanceof HTMLElement &&
          event.target.closest('input, textarea, select, [contenteditable]'))) return
      const key = event.code.replace(/^(Key|Digit)/,'')
      if (!bible && !event.shiftKey && enabled && !document.querySelector('[role="menu"]:not([popover]), :popover-open')) {
        // Ранее назначенная клавиша L на слайде сохраняет приоритет над «Снять до логотипа».
        if (key === 'L' && logoKeySlide) { event.preventDefault(); takeSlide(logoKeySlide.id); return }
        if (event.code === 'KeyL') { event.preventDefault(); clearToLogo(); return }
        if (/^[AC-EG-KM-Z0-9]$/.test(key)) {
          const target = state?.plan.find(s => !s.disabled && s.hotkey === key)
          if (target) { event.preventDefault(); takeSlide(target.id); return }
        }
      }
      if (event.code === 'KeyB') toggleOutput('black')
      if (event.code === 'KeyF') toggleOutput('freeze')
      if (!bible && event.code === 'F2' && enabled && !overlay && slide) {
        event.preventDefault()
        openEditor(slide)
      }
      if (!bible && event.key === '/') {
        event.preventDefault()
        focusSlideSearch()
      }
    }
    window.addEventListener('keydown', shortcuts)
    return () => window.removeEventListener('keydown', shortcuts)
  })

  if (!state) return <StartingConsole />

  const sections = [...new Set(state.plan.map((item) => item.section))]
  const hasPresentation = Boolean(state.library?.presentation_id)
  const slideNumbers = new Map(state.plan.map((item, index) => [item.id, index + 1]))
  const songs: SongDesk = {
    reveal, visible:dockPane === 'songs', state, connected, enabled, anchor:overlay ? undefined : slide?.id,
    command, begin:history.begin, onHint:setSongHint, close:() => setDockPane('audio'),
    drafting:monitorMode === 'draft', onFollow:followShow,
  }

  return (
    <ServiceMode.Provider value={service}>
    <DeskProfiles.Provider value={desk}>
    <div className="console presentation-console" data-bible={bible} data-verse-pending={connected && pending === 'overlay'}>
      <ConsoleHeader connected={connected} appMenu={() => showSettings('general')}>
        <OperatorBar status={status} canSearch={!!state.library} canEdit={!bible && enabled && Boolean(slide) && !overlay}
          bibleOpen={bible} mediaOpen={mediaOpen} onSearch={() => find(true)}
          canFormat={!bible && enabled && hasPresentation && !!slide && slide.kind !== 'scripture' && !overlay}
          onText={() => { if (slide) openEditor(slide, false, 'format') }}
          onThemes={() => { setMessage(''); showThemes(true) }}
          onEdit={() => { if (slide) openEditor(slide) }} onBible={focusBible}
          pane={dockPane} onPane={setDockPane} onMedia={() => toggleShelf(!mediaOpen)} onOutputs={() => openScreens()} />
        <QuickOutputs physical={physical} state={state} targets={targets} connected={connected} enabled={enabled}
          warning={warning} labels={displays?.labels} toggle={toggleScreen}/>
      </ConsoleHeader>
      {finding && state.library && <PanelBoundary close={() => find(false)}><QuickFind library={state.library} enabled={enabled} connected={connected}
        error={message} close={() => find(false)}
        searchBible={query => { find(false); setBible(true); setAddress({query}) }}
        command={(operation, edit, start) => history.libraryCommand(operation, service.active, next => {
          const found = start?.(next.plan)
          setBible(false)
          setAddress(undefined)
          setMonitorMode('draft')
          editOpenedSong(next, edit, found)
          return found
        })}/></PanelBoundary>}

      {setup && physical && displays && <PanelBoundary close={() => configure('')}><ScreenSetup state={state} displays={displays} initial={setup}
        command={command} close={() => configure('')} enabled={enabled} error={message} layouts={openLayouts}/></PanelBoundary>}
      <BibleSession open={v => { setBible(true); setAddress({verse:v}) }}>
      <PlanPlayback state={state} command={command} enabled={enabled}
        program={() => setMonitorMode('program')}>
      <DeskLayout>
        <PanelBoundary area="rail catalog-rail" resetKey={state.revision}><LibraryRail library={state.library} tab={panel}
          liveItemId={connected && state.program.base_id && !state.program.overlay ? state.program.base_item_id : null}
          onTab={tab => {
            if (!libraryOpen) desk.update({ libraryOpen: true })
            setPanel(tab)
          }} enabled={enabled}
          collapsed={catalogCollapsed} onCollapse={setCatalogCollapsed}
          error={message} canFork={!!state.plan.some(s => s.kind === 'song')}
          onCommand={(operation, edit) => history.libraryCommand(operation, service.active, next => {
            if (operation.kind === 'open_presentation' || operation.kind === 'select_plan') {
              setBible(false)
              setAddress(undefined)
            }
            editOpenedSong(next, edit)
            return undefined
          })}
          /></PanelBoundary>
        {bible && <PanelBoundary area="deck-panel bible-workspace" resetKey={state.revision}><BibleWorkspace state={state} connected={connected} enabled={enabled} error={message}
          request={address} close={focusBible} command={command} prepare={prepareVerse}
          show={showVerse}
          hide={() => command({ action:state.program.overlay ? 'dismiss' : 'clear_slide', targets:'program' }, () => {
            setOverlay(null)
            setMonitorMode('program')
          })}/></PanelBoundary>}
        <PanelBoundary area="deck-panel" resetKey={state.revision}><SlideDeck play={(id, autoplay) => command({ action:'publish', targets:'program', slide_id:id, autoplay }, () => {
            setSelected(id)
            setOverlay(null)
            setMonitorMode('program')
          })} songHint={connected ? songHint : undefined} history={history}
          openSongs={hit => prepareSong(songs, hit, () => {
            if (hit.positions.length > 1) { setDockPane('songs'); revealMatches(n => n + 1) }
          })}
          state={state} command={command} onPlace={placeSlide} onPlanSelect={history.selectPosition}
          themes={themes} closeThemes={() => showThemes(false)}
          key={state.library?.item_id ? state.library.plan_id : state.library?.presentation_id ?? 'empty'} slides={state.plan} title={state.title}
          onRename={(title) => command({ action: 'rename', title })}
          hasPresentation={hasPresentation} connected={connected} selectedId={overlay ? undefined : slide?.id} slideNumbers={slideNumbers}
          armed={state.armed} enabled={enabled} message={editor === undefined ? message : ''}
          onClearMessage={() => setMessage('')}
          onEdit={openEditor} onAction={(item, mode) => openEditor(item, false, mode)} onDuplicate={(item) => void command({ action: 'duplicate', slide_id: item.id })}
          onSong={() => openEditor(null, true)} onAdd={() => openEditor(null)} onPrepare={prepareSlide} onSelect={(id) => {
            if (state.plan.find(item => item.id === id)?.disabled) { prepareSlide(id); return }
            if (!currentInProgram(state, id)) { takeSlide(id); return }
            setSelected(id)
            setOverlay(null)
            setMonitorMode('program')
            void command({ action:'clear_slide', targets:'program' })
          }} /></PanelBoundary>
        <PanelBoundary area="media-shelf" resetKey={state.revision}><MediaShelf visible={mediaOpen} canSend={enabled}
          sending={!enabled} cue={state.program.media} live={connected ? mediaDestinations(state, compactNames) : undefined}
          destinations={[...targets.map(target => target === 'obs' && !state.preferences?.obs_background ? uiText("OBS без фона") : surfaceNames[target]),
            ...(state.stages ?? []).filter(s => state.armed && s.output.enabled).map(s => s.name)].join(' · ')}
          onBackground={(asset_id, fit, clip, view, entry, follow) => {
            setMonitorMode('program')
            void command({ action: 'background', targets: 'program', asset_id, fit, clip, view, entry, follow })
          }}
          onClose={() => toggleShelf(false)} /></PanelBoundary>
        <PanelBoundary area="output-dock" resetKey={state.revision}><OutputDock step={step} systemKeys={systemKeys} songs={songs} monitorTarget={monitorTarget} selectTarget={setMonitorTarget}
          status={status} onStatus={setStatus} studioRequest={studioRequest} onStudioOpen={() => requestStudio(undefined)}
          clearToLogo={clearToLogo} logo={Boolean(state.preferences?.logo_asset_id)} logoKeySlide={logoKeySlide?.title}
          preferences={settings ? { connected, state, command, initial: settings, displays, close: () => showSettings(false),
            screens: <ScreenSettings state={state} enabled={enabled} error={message} command={command}
              displays={displays} targets={targets} onScreen={toggleScreen} onOpen={stageHost ? undefined : openScreen}/> } : undefined}
          error={message} state={state} enabled={enabled} targets={targets} slide={overlay ? undefined : slide}
          prepared={prepared} pane={dockPane} onPane={setDockPane} command={command} toggleOutput={toggleOutput} onScreen={toggleScreen} onOpen={stageHost ? undefined : openScreen} monitorMode={monitorMode} onMonitorMode={setMonitorMode}
          onEdit={openEditor} onVerse={v => { prepareVerse(v); if (bible) setAddress({verse:v}) }} onClearPreview={() => setOverlay(value => value === overlay ? null : value)} onNotice={setMessage} /></PanelBoundary>
      </DeskLayout>
      </PlanPlayback>
      </BibleSession>
      <PanelBoundary close={editor === undefined ? undefined : () => { setEditor(undefined); setMessage('') }} resetKey={editor === undefined ? 'closed' : 'open'}>
      {editor && action === 'format' ?
        <QuickFormat initial={editor} state={state} enabled={enabled} error={message}
          close={() => { setEditor(undefined); setMessage('') }} save={operation => command({ action:'library', operation })}/> :
      editor && action && action !== 'format' && action !== 'reflow' ?
        <QuickSlide presentationId={editorPresentation.current && editorLibrary.current + '/' + editorPresentation.current} initial={editor} slides={state.plan} action={action} enabled={enabled} error={message}
          close={() => { setEditor(undefined); setMessage('') }} save={saveDeck}/> :
        editor !== undefined && <EditorSession state={state} command={command} sending={pending?.startsWith('editor_') || pending === 'cancel_advance'} presentationId={editorPresentation.current} reflow={action === 'reflow'} initial={editor} startSong={startSong} slides={state.plan} presentation={state.title}
        defaultSection={slide?.section ?? uiText("Слово")} sections={sections} enabled={enabled}
        error={message} onClearError={() => setMessage('')} onClose={() => { setEditor(undefined); setMessage('') }} onSave={saveDeck}
        retrying={(before, slides) => !!editorPresentation.current && editorWrite.current.matches({
          action:'save_deck', presentation_id:editorPresentation.current, before, slides:slides.map(alignForSave),
        })} />}
      </PanelBoundary>
    </div>
    </DeskProfiles.Provider>
    </ServiceMode.Provider>
  )
}
