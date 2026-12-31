import type { VerseTemplate, VerseBlock } from '../../protocol'

export type BlockKey = 'text' | 'reference'
export type Rect = Pick<VerseBlock, 'x' | 'y' | 'width' | 'height'>

// Начинаем с двух непересекающихся областей, сохраняя прежний шрифт и цвет.
export function separate(layout: VerseTemplate, above = layout.reference !== 'below'): VerseTemplate {
  const {font, align, background, opacity, reference_size, reference_color} = layout
  const box: VerseBlock = layout.reference_box ?? {
    font, align, background, opacity, background_enabled:false, size:reference_size,
    color:reference_color, bold:true, vertical:'center', x:layout.x, width:layout.width, y:0, height:14,
  }
  return {
    ...layout, y:above ? 24 : 6, height:70,
    reference:above ? 'above' : 'below',
    reference_box:{...box, y:above ? 6 : 80, height:14},
  }
}

export function intersects(a: Rect, b: Rect) {
  return a.x < b.x + b.width && b.x < a.x + a.width &&
    a.y < b.y + b.height && b.y < a.y + a.height
}

export function updateBlock(layout: VerseTemplate, key: BlockKey, patch: Partial<VerseBlock>): Partial<VerseTemplate> {
  if (key === 'text' || !layout.reference_box) return patch
  const box = {...layout.reference_box, ...patch}
  return {reference_box:box, reference_color:box.color, reference_size:box.size}
}
