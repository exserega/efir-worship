import { uiText } from '../../i18n.ts'
import type { Slide, SlideStyle, Surface, TextBox } from '../../protocol'
import { fillLayout } from '../../display/outputStyle'
import { fitThemeText, fitPreset, outsideFrame } from '../editor/songStack'
import { standard } from '../editor/songTemplate'
import { actualPair } from '../languages/types'
import { defaultStyle } from '../SlideAppearance'
import { newLayout } from '../editor/songObjects'
import { freeLayout } from '../editor/FreeLayout'
import { looks, worship, worshipStyle } from './worship'
import { builtins, themeFor, type Theme, type ThemeLayout } from '../slideTools'

export type Target = 'slides' | Surface

// В профиль и в оформление отдельного выхода не копируем строки песни,
// команды показа, видеовходы и настройки других выходов.
function sample(style:SlideStyle): SlideStyle {
  const { feeds, outputs, section_color, composition, ...base } = style
  if (!composition) return base
  function clean({ runs, pinned, hidden, layer, ...box }:TextBox) { return box }
  return { ...base, composition:{ ...composition, primary:clean(composition.primary),
    additional:composition.additional.map(box => ({ ...clean(box), text:'' })) } }
}

export function capture(slide:Slide): ThemeLayout {
  const pair = slide.languages && actualPair(slide.languages,slide.languages.pair)
  return { kind:slide.kind, pair, style:sample(slide.style ?? defaultStyle), media:slide.actions?.media }
}

export function expanded(slide:Slide):Slide {
  const style = slide.style ?? defaultStyle
  if (style.composition || slide.kind === 'scripture') return slide
  const composition = slide.kind === 'song' ? newLayout(style,slide.text) : freeLayout(slide,style)
  return { ...slide, style:{ ...style, composition } }
}

export function structure({ kind, style, pair }:ThemeLayout) {
  const layout = style.composition
  return [kind,pair,layout ? 'canvas' : 'simple', ...(layout?.additional.map(box => box.field ?? 'text') ?? [])].join('/')
}

export function layouts(theme:Theme): ThemeLayout[] {
  const { style, media, kind, pair } = theme
  return [{ style, media, kind, pair }, ...(theme.variants ?? [])]
}

export function matching(theme:Theme, slide:Slide) {
  return theme.kind ? suitable(layouts(theme),slide) : theme
}

export function suitable(options:ThemeLayout[], slide:Slide) {
  const key = capture(slide)
  function find(source:ThemeLayout) {
    return options.find(item => structure(item) === structure(source)) ??
      options.find(item => structure({ ...item,pair:undefined }) === structure({ ...source,pair:undefined }))
  }
  return find(key) ?? (!key.style.composition ? find(capture(expanded(slide))) : undefined)
}

const positions = [uiText("Сверху"), uiText("По центру"), uiText("Снизу")]
export const songs:Theme[] = positions.map((name,i) => ({ name, style:defaultStyle }))
function positionSong(slide:Slide, position:number): SlideStyle | undefined {
  const style = slide.style ?? defaultStyle
  const old = style.composition
  if (slide.kind !== 'song' || (old && (old.additional.length > 1 || old.additional[0]?.field))) return
  const paired = !!old?.additional.length
  const height = old?.height ?? (style.layout ? 720 : 1080)
  const { primary, second } = standard(height,paired)
  const width = old?.width ?? 1920
  const middle = height * .5
  const format = { x:width*.06, width:width*.88, balanced:true, sizing:'wrap' as const,
    vertical: (['top','center','bottom'] as const)[position] }
  const scale = Math.min(width/1920,height/900)
  const size = 76 * scale
  const y = middle - (paired ? 1.28 : .58) * size
  return { ...defaultStyle, composition:{ width,height,
    primary:{ ...primary, ...format, size, y, height:size * 1.16 },
    additional:paired ? [{ ...second!, ...format, text:'', size:size * .76, y:y+size*1.55, height:size*.9 }] : [] } }
}

function styled(slide:Slide, theme:Theme, media:boolean): Slide | undefined {
  const style = slide.style ?? defaultStyle
  const position = songs.indexOf(theme)
  const look = looks[worship.indexOf(theme)]
  if (!look && position < 0 && !theme.kind) return themeFor(slide,theme,!builtins.includes(theme),media)
  const match = matching(theme,slide)
  const template = look ? worshipStyle(slide,look) : position < 0 ? match?.style : positionSong(slide,position)
  if (!template) return
  const result = { ...template, feeds:style.feeds, section_color:style.section_color, outputs:style.outputs }
  if (template.composition) {
    const layout = fillLayout(template.composition,expanded(slide).style?.composition)
    const anchor = position >= 0 ? [0,.5,1][position] : look?.anchor ?? look?.center ?? .5
    result.composition = position >= 0 || look ? fitPreset(slide,layout,anchor) : fitThemeText(slide,layout)
    if (!result.composition || outsideFrame(result.composition)) return
  }
  const actions = media && match?.media ? { ...slide.actions, media:match.media } : slide.actions
  return { ...slide, style:result, actions }
}

export function applyTheme(slide:Slide, theme:Theme | null, target:Target, media:boolean): Slide | undefined {
  const style = slide.style ?? defaultStyle
  if (!theme) {
    if (target === 'slides' || !style.outputs?.[target]) return slide
    const outputs = { ...style.outputs }
    delete outputs[target]
    return { ...slide, style:{ ...style, outputs } }
  }
  if (slide.kind === 'scripture' && (target !== 'slides' || slide.verse_templates &&
      Object.keys(slide.verse_templates).length || slide.parallel_text)) return
  const next = styled(slide,theme,media && target === 'slides')
  if (!next || target === 'slides') return next
  return { ...slide, style:{ ...style, outputs:{ ...style.outputs, [target]:sample(next.style!) } } }
}
