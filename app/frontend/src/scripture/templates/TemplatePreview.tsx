import { uiText } from '../../i18n.ts'
import { useRef, useState, type PointerEvent } from 'react'
import { Scan } from 'lucide-react'
import { VerseCanvas } from '../../display/VerseCanvas'
import type { ScriptureText, Surface, VerseTemplate, VerseBlock } from '../../protocol'
import { frameHeight } from '../../display/audienceShape'
import { intersects, updateBlock, type BlockKey, type Rect } from './blocks'
import { usePreviewPassage } from './PreviewPassage'

interface Props {
  surface: Surface
  verse: ScriptureText
  layout: VerseTemplate
  active: BlockKey
  select: (key: BlockKey) => void
  change: (patch: Partial<VerseTemplate>) => void
}

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, Math.round(n)))
}

export function TemplatePreview({ surface, verse, layout, active, select, change }: Props) {
  const [audience, setAudience] = useState(surface === 'audience')
  const height = frameHeight('audience')
  const [guides, showGuides] = useState(true)
  const [size, setSize] = useState(layout.size)
  const [addressSize, setAddressSize] = useState(layout.reference_size)
  const {displayed, options} = usePreviewPassage(verse)
  const address = layout.reference !== 'hidden' ? layout.reference_box : undefined
  const drag = useRef<{x: number; y: number; resize: boolean; start: Rect} | null>(null)

  function move(event: PointerEvent<HTMLDivElement>, key: BlockKey) {
    const d = drag.current
    if (!d || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const rect = event.currentTarget.parentElement!.getBoundingClientRect()
    const dx = (event.clientX - d.x) * 100 / rect.width
    const dy = (event.clientY - d.y) * 100 / rect.height
    const start = d.start
    const patch = d.resize ? {
      width: clamp(start.width + dx, 20, 100-start.x),
      height: clamp(start.height + dy, key === 'text' ? 15 : 6, 100-start.y),
    } : {
      x: clamp(start.x + dx, 0, 100-start.width), y: clamp(start.y + dy, 0, 100-start.height),
    }
    change(updateBlock(layout, key, patch))
  }

  function outline(key: BlockKey, block: VerseBlock) {
    const {x,y,width,height} = block
    const name = key === 'text' ? uiText("Стих") : uiText("Адрес")
    return <div className="vt-bounds" data-block={key} data-active={active === key || !address}
      style={{left:x+'%',top:y+'%',width:width+'%',height:height+'%'}}
      title={name + uiText(" · Перетащите блок или потяните за угол")}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return
        select(key)
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = {x:e.clientX, y:e.clientY, resize:e.target !== e.currentTarget, start:block}
      }} onPointerMove={e => move(e,key)} onLostPointerCapture={() => { drag.current = null }}>
      <i/>
    </div>
  }

  return <div className="vt-proof">
    <div className="vt-sizes">
      {options ?? <strong>{uiText("Предпросмотр")}</strong>}
      {height === 1080 ? <span>1920 × {height}</span> : <div className="vt-group">
        <button type="button" aria-pressed={!audience} onClick={() => setAudience(false)}>1920 × 1080</button>
        <button type="button" aria-pressed={audience} onClick={() => setAudience(true)}>1920 × {height}</button>
      </div>}
      <button type="button" aria-pressed={guides} aria-label={uiText("Рамки блоков")} title={uiText("Рамки блоков")}
        onClick={() => showGuides(!guides)}><Scan size={16}/></button>
    </div>
    <div className="vt-space">
      <div className="vt-canvas" data-audience={audience}>
        <VerseCanvas surface={audience ? 'audience' : 'stage'} verse={displayed} layout={layout} onFit={setSize} onReferenceFit={setAddressSize}/>
        {guides && outline('text', layout)}
        {guides && address && outline('reference', address)}
      </div>
    </div>
    <div className="vt-caption">
      {address && intersects(address,layout)
        ? <span data-reduced="true">{uiText("Блоки пересекаются")}</span>
        : <span>{displayed.reference.split(' · ')[0]}</span>}
      <span data-reduced={size < layout.size}>{size < layout.size ? uiText("Автоподбор · ") : uiText("Стих · ")}{Math.round(size)} px</span>
      {address && <span data-reduced={addressSize < address.size}>{uiText("Адрес · ")}{Math.round(addressSize)} px</span>}
    </div>
  </div>
}
