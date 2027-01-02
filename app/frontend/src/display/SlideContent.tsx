import { uiText } from '../i18n.ts'
import { tickerVisible } from './SlideTicker'
import { displayVerse, layoutFor, single } from './verseLayout'
import { forOutput } from './outputStyle'
import { SceneArt } from './SceneArt'
import { InputLayers, InputMode } from '../live/InputPicture'
import { fontFamily } from './fonts'
import { VerseCanvas } from './VerseCanvas'
import { StageLyrics } from './StageLyrics'
import { plainText } from './plainText'
import { effectStyle } from './effectStyle'
import { SongCanvas, type RenderText } from './SongCanvas'
import { BookOpen, Layers3, ListMusic, Type } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import type { Display, Material, ShowLayers, Slide, Surface } from '../protocol'

export const kindIcons = { title: Layers3, song: ListMusic, scripture: BookOpen, text: Type }

interface SlideContentProps {
  material: Material
  surface?: Surface
  styled?: boolean
  renderText?: RenderText
  renderLabel?: (field: 'title' | 'reference') => ReactNode
}

export function SlideContent({ material, styled = true, renderText, renderLabel, surface = 'audience' }: SlideContentProps) {
  const feeds = styled && <InputLayers items={material.style?.feeds}/>
  const layout = !renderText && !renderLabel && layoutFor(material,surface)
  if (layout) {
    if (layout !== single) return <VerseCanvas surface={surface} verse={material} layout={layout}/>
    // Фон остаётся у слайда: тема и полупрозрачная подложка поверх видео задаются в CSS.
    const verse = material.reference ? material : {...material,reference:material.title}
    return <div className="slide-content kind-scripture" data-theme={material.style?.theme}>
      {feeds}
      <VerseCanvas surface={surface} verse={verse} layout={layout} slideStyle={styled ? material.style : undefined}/>
    </div>
  }
  if (styled && material.style?.composition && material.kind !== 'scripture') {
    const frame = <SongCanvas layout={material.style.composition} text={material.text} renderText={renderText}>
      {material.style.scene && <SceneArt scene={material.style.scene} layout={material.style.composition} renderText={renderText}/>}
      {feeds}
    </SongCanvas>
    if ((material.kind === 'song' || material.style.scene) && material.style.theme === 'original') return frame
    return <div className="free-frame" data-theme={material.style.theme} data-kind={material.kind}>{frame}</div>
  }
  const format = styled ? material.style?.body_format : undefined
  const heading = styled ? material.style?.label_format : undefined
  const bodyStyle = {...plainText(format), ...effectStyle(styled ? material.style?.effects : undefined)}
  const labelStyle = {...plainText(heading), ...effectStyle(heading?.effects)}
  const body = renderText ? renderText(material.text, 0) : material.text
  if (styled && material.kind === 'song' && material.style?.layout === 'lyrics_1920x720') {
    if (format?.vertical) {
      bodyStyle.bottom = 'auto'
      bodyStyle.top = {top:'4%',center:'50%',bottom:'96%'}[format.vertical]
      bodyStyle.translate = {top:'none',center:'0 -50%',bottom:'0 -100%'}[format.vertical]
    }
    return <div className="wide-song" data-theme={material.style.theme}><div className="wide-song-canvas">{feeds}<p data-copy="0" style={bodyStyle}>{body}</p></div></div>
  }
  const KindIcon = kindIcons[material.kind]
  const label = material.kind === 'title' || !material.reference ? 'title' : 'reference'
  const caption = material.kind === 'song' ? null : renderLabel ? renderLabel(label) : material[label]
  const font = material.style?.font
  const size = material.style?.text_size
  return (
    <div className={'slide-content kind-' + material.kind} data-dense={material.text.length > 180}
      data-theme={material.style?.theme} data-align={material.style?.align} data-scale={material.style?.scale}
      data-font={material.style?.font} data-vertical={format?.vertical ?? heading?.vertical ?? material.style?.vertical} data-bold={material.style?.bold}
      data-text-size={size == null ? undefined : true} style={{
        fontFamily: font && !['arial', 'segoe', 'georgia'].includes(font) ? fontFamily(font) : undefined,
        '--exact-text-size': size == null ? undefined : `${size / 19.2}cqw`,
      } as CSSProperties}>
      {feeds}
      {material.style?.feeds?.length && !material.text && !renderText ? null : material.kind === 'title' ? (
        <><span className="title-marker"><Layers3 size={24} /></span><h2 data-copy="1" style={labelStyle}>{caption}</h2><p data-copy="0" style={bodyStyle}>{body}</p></>
      ) : material.kind === 'song' ? (
        <p data-copy="0" style={bodyStyle}>{body}</p>
      ) : (
        <><KindIcon className="slide-emblem" size={20} /><p data-copy="0" style={bodyStyle}>{body}</p>
          {caption && <span data-copy="1" style={labelStyle} className={material.reference ? 'slide-reference' : 'slide-name'}>{caption}</span>}</>
      )}
    </div>
  )
}

export type SurfaceProps = {
  surface: Display; material: Material; next?: Slide | null; layers?: ShowLayers
}

export function SurfaceContent({ held, entrance = true, ...props }: SurfaceProps & { held?: boolean; entrance?: boolean }) {
  return <InputMode.Provider value={held ? 'hold' : 'live'}>
    {entrance ? <SurfaceTransition {...props}/> : <SurfaceBody {...props}/>}
  </InputMode.Provider>
}

function SurfaceTransition(props: SurfaceProps) {
  const { view, take_id } = props.material
  if (!view || view.transition === 'cut' || view.transition === 'instant' || props.surface === 'stage' || !take_id) return <SurfaceBody {...props}/>
  return <div key={take_id} className="cue-in slide-entrance" data-transition={view.transition}
    style={{ animationDuration: view.duration + 'ms' }}><SurfaceBody {...props}/></div>
}

function SurfaceBody({ surface, material, next, layers }: {
  surface: Display; material: Material; next?: Slide | null; layers?: ShowLayers
}) {
  const ticker = layers?.slide_ticker
  const boxes = material.style?.composition
  if (boxes && (surface === 'audience' || surface === 'obs')) {
    const items = [boxes.primary,...boxes.additional]
    const moving = items.findIndex(b => b.motion_keep && b.entrance?.startsWith('ticker_') && !b.hidden)
    if (moving >= 0) {
      const hidden = tickerVisible(ticker,surface) && ticker?.block_index === moving
      const copy = { ...boxes,primary:{...boxes.primary},additional:boxes.additional.map(b => ({...b})) }
      const target = moving ? copy.additional[moving-1] : copy.primary
      if (hidden) target.hidden = true
      else target.entrance = undefined
      material = { ...material,style:{ ...material.style!,composition:copy } }
    }
  }
  if (material.view?.ticker && !ticker?.layout && tickerVisible(ticker,surface)) {
    const { scene, composition, feeds } = material.style ?? {}
    return <div className={'surface-content surface-' + surface}>
      {composition && scene && <SongCanvas layout={composition} text="" renderText={() => <span/>}>
        <SceneArt scene={scene} layout={composition}/>
      </SongCanvas>}
      <InputLayers items={feeds}/>
    </div>
  }
  const output = surface === 'scripture' ? 'obs' : surface
  const styled = forOutput(material, surface)
  const override = styled !== material
  material = styled
  const layout = layoutFor(material,output)
  const custom = layout && layout !== single && <VerseCanvas surface={output} layout={layout} verse={material}/>
  if (surface !== 'stage' && custom) return custom
  if (output === 'obs' && material.kind === 'scripture') material = displayVerse(material)
  if (surface === 'obs' && (override || material.style?.feeds?.length || boxes &&
      [boxes.primary,...boxes.additional].some(box => box.entrance))) {
    return <div className="surface-content surface-obs"><SlideContent surface="obs" material={material}/></div>
  }
  if (surface === 'obs' || surface === 'scripture') {
    return <div className="lower-third" data-dense={material.text.length > 180}>
      <p>{material.kind === 'title' ? material.title : material.text}</p>
      {material.kind !== 'song' && material.reference && <span>{material.reference}</span>}
    </div>
  }
  if (surface === 'stage') {
    if (layers?.stage_mode === 'timer') return null
    if (layers?.stage_mode === 'lyrics') return <StageLyrics material={material} next={next}
      header={Boolean(layers.stage_note || layers.timers?.stage)}/>
    if (layers?.stage_mode === 'slides') surface = 'audience'
  }
  return <div className={'surface-content surface-' + surface}>
    {custom ? <div className="verse-stage-body">{custom}</div> : <SlideContent surface={output} material={material}/>}
    {surface === 'stage' && next && (
      <aside className="stage-next"><span>{uiText("Далее")}</span><strong>{next.title}</strong><p>{next.kind === 'scripture' ? displayVerse(next).text : next.text}</p></aside>
    )}
  </div>
}
