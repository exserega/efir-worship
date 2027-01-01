import { uiText } from '../i18n.ts'
import { outputStyle, visibleLayers } from '../screens/outputs'
import { usePhysicalOutput } from '../screens/usePhysicalOutput'
import { StageCanvas } from '../stage/StageCanvas'
import { Maximize } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MediaBackdrop } from '../media/MediaBackdrop'
import { warmBlur } from '../media/warmBlur'
import { surfaceNames } from '../protocol'
import type { Display, Frame } from '../protocol'
import { useFeed } from '../transport/useFeed'
import { useOutputFade } from './useOutputFade'
import { ShowGraphics } from './ShowGraphics'
import { LiveSurface } from './LiveSurface'
import { DisplayBoundary } from '../recovery/DisplayBoundary'

export function DisplayViewer({ surface }: { surface: Display }) {
  const screen = surface === 'stage' ? new URLSearchParams(location.search).get('screen') : null
  const { snapshot, connected } = useFeed<Frame>('/ws/' + surface + (screen ? '?screen=' + encodeURIComponent(screen) : ''))
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    if (connected) return
    const timer = setTimeout(() => setExpired(true), 3000)
    return () => { clearTimeout(timer); setExpired(false) }
  }, [connected])
  useEffect(() => {
    document.documentElement.dataset.display = surface === 'scripture' ? 'obs' : surface
    document.title = uiText("Эфир — ") + (surface === 'scripture' ? uiText("Только Писание") : surfaceNames[surface])
    return () => { delete document.documentElement.dataset.display }
  }, [surface])
  useEffect(() => surface === 'audience' ? warmBlur() : undefined, [surface])
  const { settings, size } = usePhysicalOutput()
  const params = new URLSearchParams(location.search)
  const physical = params.has('physical')
  const raw = expired || (physical && !settings) ? null : snapshot
  const configured = settings && raw && (raw.mode === 'live' || raw.mode === 'frozen')
  const frame = configured && surface === 'audience'
    ? {...raw, media:settings.media ? raw.media : null, material:settings.slides ? raw.material : null,
        layers:visibleLayers(raw.layers,settings)}
    : raw
  useEffect(() => {
    if (surface !== 'audience' && surface !== 'stage') return
    const host = (window as Window & { chrome?: { webview?: { postMessage: (value: string) => void } } }).chrome?.webview
    if (!connected && expired) host?.postMessage('output-lost')
    else if (connected && frame) host?.postMessage(frame.mode === 'offline' ? 'output-off' : 'output-on')
  }, [frame?.mode, connected, surface, expired])
  const template = surface === 'stage' && frame?.layers?.template
  const scope = frame && frame.mode !== 'black' && !template
    ? [surface, screen, frame.epoch, settings?.slides, settings?.media].join('/') : null
  const fade = useOutputFade(scope, frame?.material, frame?.media)
  const material = fade.material
  const physicalStyle = settings && (configured || fade.leaving) ? outputStyle(settings,size[0],size[1]) : undefined
  return (
    <main data-frozen={frame?.mode==='frozen'} style={{...physicalStyle, ...fade.style}} className={'viewer viewer-' + (surface === 'scripture' ? 'obs' : surface) + fade.classes}>
      <DisplayBoundary surface={surface} frame={frame ? frame.epoch + '/' + frame.revision : undefined}>
      {template ? <StageCanvas layout={template} material={frame?.material} next={frame?.next_slide} layers={frame?.layers}/> : <>
      {fade.media && <MediaBackdrop cue={fade.media} leaving={fade.leavingMedia} audience={!fade.leavingMedia && surface === 'audience' && !params.has('mirror')} />}
      {frame && material && <LiveSurface key={scope} leaving={fade.leavingSlide} surface={surface} held={frame.mode === 'frozen'} material={material} next={frame.next_slide} layers={frame.layers} />}
      <ShowGraphics surface={surface} layers={frame?.mode === 'live' || frame?.mode === 'frozen' ? frame.layers : undefined} />
      </>}
      </DisplayBoundary>
      {!physical && !settings && surface !== 'obs' && surface !== 'scripture' && <button className="fullscreen icon-button" type="button" aria-label={uiText("Во весь экран")}
        onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}>
        <Maximize size={20} />
      </button>}
    </main>
  )
}
