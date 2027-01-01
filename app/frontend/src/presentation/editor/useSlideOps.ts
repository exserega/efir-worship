import { uiText } from '../../i18n.ts'
import { protectionHint, useProtected } from '../serviceGuard'
import type { Slide } from '../../protocol'
import type { useEditorHistory } from './useEditorHistory'
import { insertAfter, insertTexts, mergeSlides, setSection, splitSlide, titleFrom, type Pair } from './songEdit'
import { editObject } from './songObjects'

export type Notify = (text: string, undo?: boolean) => void

// Правки порядка и состава слайдов. Карточки, меню и текст песни вызывают одни команды.
export function useSlideOps(history: ReturnType<typeof useEditorHistory>, busy: boolean, reset: () => void, notify: Notify) {
  const locked = useProtected()
  const { slides, commit, batchSelection } = history

  function apply(result: Pair | string, message: string) {
    if (typeof result === 'string') {
      notify(result)
      return
    }
    reset()
    batchSelection.clear()
    commit(result.slides, result.active)
    notify(message, true)
    return result.active
  }
  const saved = (slide?: Slide) => locked && !!slide && history.saved.some(s => s.id === slide.id)

  return {
    split: (at: number, offset?: number, blank?: boolean) => busy ? undefined :
      apply(splitSlide(slides, at, offset, blank), blank ? '' : uiText("Слайд ") + (at + 1) + uiText(" разделён")),
    merge: (at: number) => busy ? undefined :
      apply(saved(slides[at + 1]) ? protectionHint : mergeSlides(slides, at), uiText("Слайды ") + (at + 1) + uiText(" и ") + (at + 2) + uiText(" объединены")),
    insert: (at: number) => busy ? undefined : apply(insertAfter(slides, at), ''),
    // Первый абзац остаётся на этом слайде, следующие продолжают песню.
    paste(at: number, value: string) {
      if (busy) return
      const [first, ...rest] = value.split(/\n[ \t]*\n+/).map(part => part.trim()).filter(Boolean)
      const slide = slides[at]
      if ([first, ...rest].some(part => part.length > 1600)) return notify(uiText("В одном слайде помещается до 1600 символов"))
      const filled = { ...slide, title: slide.title === titleFrom(slide.text) ? titleFrom(first) : slide.title, reprise: undefined,
        ...(slide.style?.composition ? editObject(slide, 0, { text: first }) : { text: first }) }
      apply(insertTexts(slides.map(s => s === slide ? filled : s), at, rest), uiText("Добавлено слайдов · ") + rest.length)
    },
    section(ids: Set<string>, name: string) {
      const next = busy ? slides : setSection(slides, ids, name)
      if (next === slides) return
      commit(next)
      notify(ids.size > 1 ? uiText("Раздел «") + name.trim() + uiText("» · слайдов ") + ids.size : '', true)
    },
  }
}
export type SlideOps = ReturnType<typeof useSlideOps>
