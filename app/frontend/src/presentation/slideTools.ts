import { uiText } from '../i18n.ts'
import type { Slide, SlideStyle, SlideView } from '../protocol'
import { defaultStyle, themes } from './SlideAppearance'
import { editObject } from './editor/songObjects'
import { typography } from './editor/songStyles'

export const basicView: SlideView = { transition:'cut', duration:500, destination:'all', audience:'normal' }

export const sections = {
  clear:uiText("Убрать"), audience:uiText("Вид зрительного зала"), stage:uiText("Сцена"), destination:uiText("Назначение слайда"),
  timer:uiText("Таймер"), prop:uiText("Оверлеи"), message:uiText("Сообщение"), media:uiText("Мультимедиа"), audio:uiText("Аудио"), macro:uiText("Макрос"),
}
export type Section = keyof typeof sections
export type Tool = Section | 'ticker' | 'hotkey' | 'delay' | 'transition' | 'deckTransition' | 'layout' | 'group' | 'label' | 'theme' | 'create' | 'groups' | 'labels' | 'themes'
export type Mark = { name: string; color: string }
export type ThemeLayout = { style: SlideStyle; media?: string; kind?: Slide['kind']; pair?: string }
export type Theme = ThemeLayout & { name: string; variants?: ThemeLayout[]; folder?: string }
export type Presets = { layouts: import('./SlideLayouts').SavedLayout[]; group: Mark[]; label: Mark[]; theme: Theme[]; withMedia: boolean; recentThemes?: string[] }
export const presetKey = 'efir-slide-presets-v1'

const series = (name: string, color: string, count = 0) => Array.from({ length: count + 1 },
  (_, i) => ({ name: name + (i ? ' ' + i : ''), color }))
export function readPresets(): Presets {
  const initial: Presets = {
    group: [...series(uiText("Куплет"),'#287bc2',6), ...series(uiText("Припев"),'#d62b48',5), ...series(uiText("Проигрыш"),'#b039af',3),
      ...series(uiText("Предприпев"),'#c13c70'), ...series(uiText("Мост"),'#7958b2'), ...series(uiText("Тег"),'#bd592c'),
      ...[uiText("Вступление"),uiText("Вольта"),uiText("Кода"),uiText("Интермедия"),uiText("Вамп"),uiText("Вертушка"),uiText("Пусто")].map((name,i) =>
        ({ name, color: ['#ac8623','#8d8021','#a2671b','#128470','#138746','#26704e','#545454'][i] }))],
    label: [uiText("Пустой слайд"),uiText("Инструментальная партия"),uiText("Повтор"),uiText("Декламация")].map(name => ({ name, color:'#adbaca' })),
    layouts: [], theme: [], withMedia: false,
  }
  try { return { ...initial, ...JSON.parse(localStorage.getItem(presetKey) || '{}') } }
  catch { return initial }
}

export const presetsChanged = 'efir-slide-presets-changed'
export function storePresets(next: Presets) {
  localStorage.setItem(presetKey, JSON.stringify(next))
  window.dispatchEvent(new Event(presetsChanged))
}

export const builtins = themes.map(({ id, label }) => ({ name: label, style: { ...defaultStyle, theme:id } }))

export function themeFor(slide: Slide, theme: Theme, custom: boolean, withMedia: boolean): Slide {
  const current = slide.style ?? defaultStyle
  const { composition, layout, section_color } = current
  const style = custom ? { ...theme.style, section_color, composition, layout, feeds:current.feeds,
    outputs:current.outputs } : { ...current, scene:undefined, theme: theme.style.theme }
  let next: Slide = { ...slide, style }
  if (composition && custom && theme.style.composition) {
    next = { ...next, ...editObject(next, 0, typography(theme.style.composition.primary), true) }
  }
  if (custom && withMedia && theme.media) next.actions = { ...slide.actions, media: theme.media }
  return next
}

export function assignGroup(slides: Slide[], from: Slide, mark: Mark) {
  const first = slides.findIndex(s => s.id === from.id)
  let end = first + 1
  while (end < slides.length && slides[end].section === from.section) end++
  return slides.map((slide, i) => i < first || i >= end ? slide : { ...slide, section: mark.name,
    style: { ...(slide.style ?? defaultStyle), section_color: mark.color } })
}

export function activeActions(slide: Slide) {
  const a = slide.actions
  const v = slide.view ?? basicView
  return (Object.keys(sections) as Section[]).filter(k => {
    if (k === 'clear') return !!a?.clear?.length
    if (k === 'audience') return v.audience !== 'normal'
    if (k === 'destination') return v.destination !== 'all'
    if (k === 'message') return a?.message || a?.stage_note
    return a?.[k]
  })
}
