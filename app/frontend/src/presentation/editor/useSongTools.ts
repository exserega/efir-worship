import { uiText } from '../../i18n.ts'
import { useDeferredValue, useMemo } from 'react'
import { checkSong, fixSong, type Issue } from './songCheck'
import { songColors } from './songColors'
import { songOf } from './songEdit'
import { sameSlide } from './songStyles'
import { replaceAll } from './songText'
import type { useEditorHistory } from './useEditorHistory'
import type { Notify } from './useSlideOps'

// Действия со всей текущей песней. Каждое записывается одним шагом отмены.
export function useSongTools(history: ReturnType<typeof useEditorHistory>, notify: Notify, reset: () => void) {
  const { selected } = history
  const slides = useMemo(() => songOf(history.slides, selected), [history.slides, selected])
  const colors = useMemo(() => songColors(slides), [slides])
  // Проверка измеряет каждую строку. Во время набора она ждёт свободного момента.
  const checked = useDeferredValue(slides)
  const { read } = history.similar
  const issues = useMemo(() => checked[0]?.kind === 'song' ? checkSong(checked, s => read(s).frame) : [], [checked, read])

  function fix(list: Issue[]) {
    const next = fixSong(history.slides, deck => {
      const current = deck.find(s => s.id === selected.id)
      return current ? songOf(deck, current) : []
    }, list.map(i => i.kind))
    if (next.length === history.slides.length && next.every((s, i) => sameSlide(s, history.slides[i]))) {
      return notify(uiText("Здесь нужна ваша правка. Автоматически вписать текст не получилось."))
    }
    reset()
    history.batchSelection.clear()
    history.commit(next)
    notify(list.length > 1 ? uiText("Песня исправлена") : uiText("Исправлено · ") + list[0].title, true)
  }
  function replace(query: string, value: string) {
    const next = replaceAll(history.slides, new Set(slides.map(s => s.id)), query, value)
    const count = next.filter((s, i) => s !== history.slides[i]).length
    if (!count) return
    history.commit(next)
    notify(uiText("Заменено на слайдах · ") + count, true)
  }
  return { slides, colors, issues, fix, replace }
}
