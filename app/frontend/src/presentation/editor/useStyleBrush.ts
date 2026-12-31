import { fontFamily } from '../../display/fonts'
import { useEffect, useReducer, useState } from 'react'
import type { Material, SongLayout } from '../../protocol'
import { editObject } from './songObjects'
import { boxes, typography } from './songStyles'

export interface Brush {
  hover: (index?: number) => void
  apply: (index: number) => void
  style: ReturnType<typeof typography>
  cancel: () => void
  layout: SongLayout
  target?: number
}

export function useStyleBrush(material: Material, change: (patch: Partial<Material>) => void, select: (index: number) => void) {
  const [style, setStyle] = useState<ReturnType<typeof typography>>()
  const [target, hover] = useState<number>()
  const layout = material.style?.composition
  const [, remeasure] = useReducer(n => n + 1, 0)
  // У одного семейства разные файлы для разных алфавитов. Замеряем заново после догрузки.
  useEffect(() => {
    if (!style || !layout) return
    const font = (style.italic ? 'italic ' : '') + (style.bold ? '700 ' : '400 ') + style.size + 'px ' + fontFamily(style.font)
    const sample = [material.text, ...layout.additional.map(box => box.text)].join('')
    let active = true
    document.fonts.load(font, sample).then(() => { if (active) remeasure() }, () => {})
    return () => { active = false }
  }, [style, layout, material.text])

  function cancel() {
    setStyle(undefined)
    hover(undefined)
  }
  function toggle(index: number) {
    if (style || !layout) return cancel()
    setStyle(typography(boxes(layout)[index]))
  }
  const brush: Brush | undefined = style && layout ? {
    style, cancel, layout, hover, target,
    apply(index) {
      change(editObject(material, index, style))
      select(index)
      cancel()
    },
  } : undefined
  // При примерке меняется только изображение. Области попадания остаются на прежних местах.
  const preview = brush && style && target !== undefined && target <= brush.layout.additional.length
    ? { ...material, ...editObject(material, target, style) } : undefined
  return { brush, preview, toggle, cancel, clearTarget: () => hover(undefined) }
}
