import type { Scene, SongLayout } from '../protocol'
import { textStyle, type RenderText } from './SongCanvas'
import { isExtended, MotionCopy } from './MotionCopy'

// Отдельный контекст слоёв под текстом и видеовходами.
export function SceneArt({ scene,layout,renderText }:{ scene:Scene; layout:SongLayout; renderText?:RenderText }) {
  return <div className="scene-art" style={{ position:'absolute', inset:0, isolation:'isolate',
    pointerEvents:'none' }}>
    {scene.objects.map((obj,i) => {
      const style = textStyle(obj,layout,i)
      if (obj.kind === 'caption') return <div key={i} data-copy={'art'+i} className="song-box" data-entrance={obj.entrance} style={style}>
        {renderText?.(obj.caption,layout.additional.length+1+i) ??
          (isExtended(obj) ? <MotionCopy box={obj} text={obj.caption} layout={layout}/> :
            <span className="canvas-copy">{obj.caption}</span>)}
      </div>
      const outline = obj.kind === 'frame' || obj.kind === 'ring'
      return <div key={i} style={{ ...style, position:'absolute', boxSizing:'border-box',
        borderRadius:(obj.kind === 'ellipse' || obj.kind === 'ring' ? 50 : obj.radius) + '%',
        border:outline ? 100*obj.stroke/layout.width + 'cqw solid' : undefined,
        background:outline ? undefined : obj.color }}/>
    })}
  </div>
}
