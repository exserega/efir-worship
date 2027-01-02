import { SongCanvas } from './SongCanvas'
import { displayVerse, fitFields, single } from './verseLayout'
import { plainText } from './plainText'
import { effectStyle } from './effectStyle'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ScriptureText, SlideStyle, Surface, VerseBlock, VerseTemplate } from '../protocol'
import { fontFamily } from './fonts'
import './verse-canvas.css'

interface Props {
  surface?: Surface
  verse: ScriptureText
  layout: VerseTemplate
  slideStyle?: SlideStyle | null
  onFit?: (size: number) => void
  onReferenceFit?: (size: number) => void
}

// После первой загрузки гарнитуры переносы на выходе и в редакторе
// должны рассчитываться по одному и тому же шрифту.
export function useVerseFonts() {
  const [fontRevision, remeasure] = useState(0)
  useEffect(() => {
    const loaded = () => remeasure(n => n+1)
    document.fonts.addEventListener('loadingdone',loaded)
    return () => document.fonts.removeEventListener('loadingdone',loaded)
  },[])
  return fontRevision
}

export function VerseCanvas({ surface = 'audience', verse, layout, slideStyle, onFit, onReferenceFit }: Props) {
  useVerseFonts()
  verse = displayVerse(verse)
  if (layout.composition || verse.parallel_text) {
    const resolved = fitFields(layout,verse,surface)
    return <SongCanvas layout={resolved} text={verse.text}>
      {layout.background_enabled !== false && <div style={{position:'absolute',inset:0,background:layout.background,opacity:layout.opacity/100}}/>}
    </SongCanvas>
  }
  const plain = layout === single
  const body = slideStyle?.body_format
  const heading = slideStyle?.label_format
  if (plain && slideStyle) {
    const scale = {small:.82, normal:1, large:1.2}[slideStyle.scale]
    layout = {...layout, size:body?.size ?? slideStyle.text_size ?? layout.size * scale,
      font:body?.font ?? slideStyle.font ?? layout.font, bold:body?.bold ?? slideStyle.bold ?? layout.bold,
      align:body?.align ?? slideStyle.align, vertical:body?.vertical ?? slideStyle.vertical ?? layout.vertical,
      reference_size:heading?.size ?? layout.reference_size}
  }
  const [address, suffix] = verse.reference.split(' · ')
  const translation = verse.translation || suffix
  const label = plain ? verse.reference : address && layout.show_translation && translation ? address + ' · ' + translation : address
  const showLabel = layout.reference !== 'hidden' && label
  const caption = showLabel && !layout.reference_box && <span style={{ color: plain ? undefined : layout.reference_color,
    ...plainText(heading), ...effectStyle(heading?.effects), letterSpacing:heading?.tracking,
    fontSize: layout.reference_size / layout.size + 'em' }}>{label}</span>

  return <div className="verse-viewport">
    <Region layout={layout} onFit={onFit} value={verse.text} label={label} plain={plain}>
      {layout.reference === 'above' && caption}
      <p style={plain ? {...plainText(body), ...effectStyle(slideStyle?.effects),
        letterSpacing:body?.tracking, fontSize:'inherit'} : undefined}>{verse.text}</p>
      {layout.reference === 'below' && caption}
    </Region>
    {showLabel && layout.reference_box &&
      <Region layout={layout.reference_box} onFit={onReferenceFit} value={label} address>
        <span>{label}</span>
      </Region>}
  </div>
}

function Region({ layout, onFit, value, label, address, plain, children }: {
  layout: VerseBlock; onFit?: (size: number) => void; value: string; label?: string
  address?: boolean; plain?: boolean; children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const area = box.current!
    const viewport = area.parentElement!
    const text = content.current!
    let cancelled = false

    function fit() {
      const bounds = getComputedStyle(viewport)
      const clientWidth = parseFloat(bounds.width), clientHeight = parseFloat(bounds.height)
      if (cancelled || !clientWidth || !clientHeight) return
      // Одинаковая вёрстка на мониторе и в миниатюре при одинаковых пропорциях.
      const scale = clientWidth / 1920
      const width = 1920 * layout.width / 100
      const height = Math.round(clientHeight / scale) * layout.height / 100
      area.style.width = width + 'px'
      area.style.height = height + 'px'
      area.style.transform = 'scale(' + scale + ')'
      const inset = plain ? 0 : Math.min(32, height * .08)
      area.style.padding = plain ? '0' : inset + 'px ' + Math.min(46, width * .05) + 'px'
      let low = 0, high = layout.size
      function fits(size: number) {
        text.style.fontSize = size + 'px'
        return text.scrollHeight <= height - 2 * inset && text.scrollWidth <= text.clientWidth
      }
      if (fits(high)) low = high
      else {
        while (low < high) {
          const mid = Math.ceil((low + high) / 2)
          if (fits(mid)) low = mid
          else high = mid - 1
        }
        // Очень много явных переносов могут потребовать кегль меньше одного пикселя.
        if (!low) {
          low = .5
          while (!fits(low) && low > .01) low /= 2
        }
        text.style.fontSize = low + 'px'
      }
      onFit?.(low)
    }

    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(viewport)
    void document.fonts.ready.then(fit)
    return () => { cancelled = true; observer.disconnect() }
  }, [layout, value, label, onFit, plain])

  return <div className="verse-region" data-block={address ? 'reference' : 'text'} ref={box} style={{
      left: layout.x + '%', top: layout.y + '%',
      justifyContent: layout.vertical === 'top' ? 'flex-start' : layout.vertical === 'bottom' ? 'flex-end' : 'center',
      background: layout.background_enabled === false ? 'transparent'
        : layout.background + Math.round(layout.opacity * 255 / 100).toString(16).padStart(2,'0'),
      textAlign: layout.align, fontFamily: fontFamily(layout.font), color: layout.color,
      fontWeight: layout.bold ? 700 : 400,
    }}>
      <div className="verse-copy" ref={content}>{children}</div>
    </div>
}
