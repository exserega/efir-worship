import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Globe, Video } from 'lucide-react'
import type { InputFrame } from '../protocol'
import { watchInput } from '../transport/liveInputs'
import './picture.css'

export const InputMode = createContext<'tile' | 'preview' | 'live' | 'hold'>('tile')

export function InputPicture({ source, freeze, report }: {
  source: string; freeze?: boolean; report?: (value: boolean) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current!
    const context = el.getContext('2d')!
    if (freeze) return
    return watchInput(source, frame => {
      if (!frame) {
        context.clearRect(0, 0, el.width, el.height)
      } else {
        if (el.width !== frame.width || el.height !== frame.height) {
          el.width = frame.width
          el.height = frame.height
        }
        context.drawImage(frame, 0, 0)
      }
      el.dataset.signal = frame ? 'on' : 'off'
      report?.(!!frame)
    })
  }, [source, freeze, report])
  return <canvas className="input-picture" ref={canvas}/>
}

export function inputBounds(frame: InputFrame) {
  return { left: frame.x + '%', top: frame.y + '%', width: frame.width + '%', height: frame.height + '%' }
}

function Layer({ frame }: { frame: InputFrame }) {
  const mode = useContext(InputMode)
  const Icon = frame.kind === 'web' ? Globe : Video
  const [ready, report] = useState(false)
  return <div className="input-layer" data-source={frame.source} data-fit={frame.fit}
    style={{...inputBounds(frame), zIndex: frame.front ? 1000 : -1}}>
    {mode !== 'tile' && <div className="input-crop" style={{ transform: 'scale(' + frame.zoom + ')' }}>
      <InputPicture source={frame.source} freeze={mode === 'hold'} report={report}/>
    </div>}
    {(mode === 'tile' || mode === 'preview' && !ready) && <div className="input-placeholder">
      <Icon size="1.4em"/>{frame.name}
    </div>}
  </div>
}

export function InputLayers({ items }: { items?: InputFrame[] }) {
  return items?.map(frame => <Layer key={frame.id + frame.source} frame={frame}/>)
}
