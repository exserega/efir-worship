import { uiText } from '../../i18n.ts'
import { clearOverrides, rebaseRuns } from '../../display/textRuns'
import type { Material, SlideStyle, SongLayout, TextBox } from '../../protocol'
import { retainSpacing } from './songStack'
import { fitText } from './textFit'

export function slideDimensions(material: Material) {
  if (material.style?.composition) return material.style.composition
  return { width: 1920, height: material.kind === 'song' && material.style?.layout ? 720 : 1080 }
}

export function slideRatio(material: Material) {
  const { width, height } = slideDimensions(material)
  return width / height
}

export function newLayout(style: SlideStyle, text: string): SongLayout {
  const wide = style.layout === 'lyrics_1920x720'
  const primary: TextBox = {
    effects: style.effects, x: 96, y: 270, width: 1728, height: 540, font: style.font || 'Montserrat',
    size: style.text_size ?? 84, bold: !!style.bold, color: '#ffffff', caps: false,
    align: style.align, vertical: style.vertical ?? 'center', line_height: 1.15, tracking: 0,
  }
  const preset: TextBox = wide ? {
    ...primary, x: 47.33, y: 29.48, width: 1825.34, height: 150,
    font: 'Druk Wide Cyr', size: 60, bold: false, caps: true, align: 'center',
    vertical: 'bottom', line_height: .975, tracking: -3,
  } : primary
  return {
    width: 1920, height: wide ? 720 : 1080, additional: [],
    primary: fitText<TextBox>({ ...preset, sizing: 'auto', ...style.body_format }, text, 1920),
  }
}

export type BoxPatch = Partial<TextBox & { text: string }>

// Основной текст доступен отдельно от макета для поиска и титров OBS.
export function editObject(material: Material, index: number, patch: BoxPatch, fixed = false): Partial<Material> {
  const style = material.style!
  const layout = style.composition!
  const source = index === 0 ? layout.primary : layout.additional[index - 1]
  const textValue = patch.text ?? (index === 0 ? material.text : layout.additional[index - 1].text)
  if ('height' in patch) patch = { ...patch, sizing: undefined }
  else if ('width' in patch && source.sizing) patch = { ...patch, sizing: 'wrap' }
  const fit = ['runs', 'sizing', 'width', 'text', 'font', 'size', 'bold', 'italic', 'caps', 'line_height', 'tracking', 'line_accent']
    .some(key => key in patch) || ('effects' in patch && patch.effects?.curve !== source.effects?.curve)
  function apply<T extends TextBox>(box: T, changes: BoxPatch): T {
    const original = index === 0 ? material.text : layout.additional[index - 1].text
    const runs = clearOverrides(rebaseRuns(box.runs, original, textValue), changes)
    const next = { ...box, runs, ...changes }
    return fit && !fixed ? fitText(next, textValue, layout.width) : next
  }
  function position(next: SongLayout) {
    const follow = material.kind === 'song' && !fixed &&
      (('text' in patch && !('sizing' in patch)) || 'width' in patch || patch.sizing === 'auto')
    return { ...style, composition: follow ? retainSpacing(layout, next) : next }
  }
  if (index === 0) {
    const { text = material.text, ...changes } = patch
    return { text, style: position({ ...layout, primary: apply(layout.primary, changes) }) }
  }
  const additional = layout.additional.map((box, i) => i === index - 1 ? apply(box, patch) : box)
  return { style: position({ ...layout, additional }) }
}

export function appendObject(layout: SongLayout): SongLayout {
  const { width, height, additional } = layout
  const h = height / 5
  const box = fitText({
    ...layout.primary, runs: undefined, layer: undefined, hidden: undefined, pinned: undefined, x: width * .1, width: width * .8, height: h,
    y: height * (.65 - .1 * (additional.length % 6)), text: uiText("Новый текст"),
    size: Math.min(layout.primary.size, h / 2), vertical: 'center' as const,
    sizing: 'auto' as const, align: 'center' as const,
  }, uiText("Новый текст"), width)
  return { ...layout, additional: [...additional, box] }
}
