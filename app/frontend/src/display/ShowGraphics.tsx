import { TickerFrame, tickerVisible } from './SlideTicker'
import { PropStack } from '../props/PropCanvas'
import type { Display, ShowLayers } from '../protocol'
import { TimerReadout } from './TimerReadout'
import { mediaUrl } from '../media/types'
import { useSoftLayers } from './useSoftLayers'
import './show-graphics.css'

export function ShowGraphics({ surface, layers }: { surface: Display; layers?: ShowLayers }) {
  const stage = surface === 'stage'
  const root = useSoftLayers(!stage)
  if (!layers || surface === 'scripture') return null
  const text = stage ? layers.stage_note : layers.message
  return <div ref={root} className={stage && layers.stage_mode === 'timer' ? 'show-graphics timer-stage' : 'show-graphics'}>
    {layers.slide_ticker && tickerVisible(layers.slide_ticker,surface) &&
      <TickerFrame settings={layers.slide_ticker} frozen={layers.clock_ms}/>}
    {!stage && layers.props && <PropStack cues={layers.props.filter(c => c.prop.targets.includes(surface))} frozen={layers.clock_ms}/>}
    {layers.timers?.[surface] && <TimerReadout timer={layers.timers[surface]}/> }
    {!stage && layers.prop && <img src={mediaUrl(layers.prop)} alt={layers.prop.name} />}
    {text && <div key={text} className={'show-banner' + (stage ? ' stage-note' : '')}>{text}</div>}
  </div>
}
