import type { Material, Slide, SlideStyle, TextBox } from '../../protocol'
import { editObject, newLayout, type BoxPatch } from './songObjects'
import { songScope } from './songStyles'
import { fitText } from './textFit'

export function animateBlock(selected:Slide, material:Material, index:number, patch:BoxPatch):Slide {
  const next = { ...selected, ...editObject(material,index,patch) }
  // Общий режим строки слайда скрыл бы остальные рамки при показе.
  if (next.view?.ticker && patch.entrance) next.view = { ...next.view,ticker:undefined }
  const layout = next.style?.composition
  if (layout && patch.motion_keep) {
    // Непрерывная дорожка одна. Обычная анимация других рамок остаётся.
    function local<T extends TextBox>(box:T, i:number):T {
      return i === index || !box.motion_keep ? box : { ...box,motion_keep:false }
    }
    next.style = { ...next.style!, composition:{ ...layout,primary:local(layout.primary,0),
      additional:layout.additional.map((box,i) => local(box,i+1)) } }
  }
  return next
}

// Старые слайды рисуют текст без рамки. Сохраняем его собственные параметры
// при переходе в редактируемый макет, включая поля и масштаб обычного кадра.
function motionLayout(style: SlideStyle, text: string) {
  const layout = newLayout(style, text)
  if (style.layout === 'lyrics_1920x720') return layout
  const scale = { small: .82, normal: 1, large: 1.2 }[style.scale]
  const size = style.text_size ?? (text.length > 180 ? 48 : 88.32) * scale
  const font = !style.font || style.font === 'segoe' ? 'Segoe UI Variable' : style.font
  const color = style.theme === 'black' ? '#ffffff' : style.theme === 'sand' ? '#39392d' : '#f6f1df'
  const primary = fitText<TextBox>({
    ...layout.primary, font, size, color, sizing: 'wrap', line_height: 1.24,
    x: 96, y: 96, width: 1728, height: 888, ...style.body_format,
  }, text, layout.width)
  return { ...layout, primary }
}

function motionSettings(box?: TextBox) {
  const entrance = box?.entrance
  const ticker = entrance?.startsWith('ticker_')
  return {
    entrance,
    motion_seconds: entrance ? box?.motion_seconds : undefined,
    motion_loop: entrance && box?.motion_loop || undefined,
    motion_bottom: ticker && box?.motion_bottom || undefined,
    motion_keep: ticker && box?.motion_keep || undefined,
    perspective_angle: entrance === 'crawl' ? box?.perspective_angle ?? 52 : undefined,
  }
}

// Сохраняем отдельные рамки перевода и не переносим в песню оформление образца.
export function songMotion(slides: Slide[], selected: Slide, index: number, source: TextBox,
  commit: (next: Slide[]) => void) {
  if (selected.kind !== 'song') return
  const song = slides.filter(songScope(slides, selected))
  if (song.length < 2) return
  const patch = motionSettings(source)
  const keys = Object.keys(patch) as (keyof typeof patch)[]
  const changes = new Map<Slide, number>()
  let fallback = false
  for (const slide of song) {
    const layout = slide.style?.composition
    const other = index > 0 ? layout?.additional[index - 1] : undefined
    if (index > 0 && !other) fallback = true
    const current = motionSettings(other ?? layout?.primary)
    if (keys.some(key => patch[key] !== current[key]) ||
        (patch.entrance && slide.view?.ticker)) {
      changes.set(slide, other ? index : 0)
    }
  }
  function apply() {
    if (!changes.size) return
    commit(slides.map(slide => {
      const at = changes.get(slide)
      if (at === undefined) return slide
      const style = slide.style ?? { theme: 'original', align: 'center', scale: 'normal' }
      const composition = style.composition ?? motionLayout(style, slide.text)
      return animateBlock(slide, { ...slide, style: { ...style, composition } }, at, patch)
    }))
  }
  const manual = !selected.song_id && song.some(slide => slide.title !== selected.title)
  return { count: song.length, manual, fallback, applied: !changes.size, apply }
}
