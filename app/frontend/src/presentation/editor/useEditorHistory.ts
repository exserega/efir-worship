import { uiText } from '../../i18n.ts'
import type { Draft } from './draftStore'
import { rebaseRuns } from '../../display/textRuns'
import { useMemo, useRef, useState } from 'react'
import type { Slide } from '../../protocol'
import { defaultStyle } from '../SlideAppearance'
import { titleFrom } from './songEdit'
import { editObject } from './songObjects'
import { useGridSelection } from './useGridSelection'
import { useSimilarSlides } from './useSimilarSlides'
import { sameSlide } from './songStyles'

type Frame = { slides: Slide[]; active: string }
type Group = string | object

export function blankSlide(section: string): Slide {
  return { id: crypto.randomUUID(), section, text: '', title: '', reference: '', kind: 'text',
    style: { ...defaultStyle, theme: 'black' } }
}

export function problem(slide: Slide) {
  if (!slide.title.trim() || slide.title.trim().length > 100) return uiText("проверьте название")
  if (!slide.section.trim() || slide.section.trim().length > 100) return uiText("проверьте раздел")
  if (!slide.text.trim() && !slide.style?.feeds?.length && !(slide.kind === 'song' && slide.style?.composition)) return uiText("введите текст")
  if (slide.reference.length > 120) return uiText("подпись длиннее 120 символов")
  if (slide.text.length > 1600) return uiText("слишком длинный текст")
}

// Один снимок хранит порядок и текущий ID. Неизменённые объекты общие для шагов истории.
export function useEditorHistory(initial: Slide | null, section: string, original: Slide[], fixed = false, presentationId?: string, recovered?: Draft) {
  const [opened] = useState(recovered?.before ?? original)
  const [saved, setSaved] = useState(opened)
  const [start] = useState<Frame>(() => {
    if (recovered?.song && !opened.length && recovered.slides.length === 1 &&
        !recovered.slides[0].text && !recovered.slides[0].title) {
      return { active: recovered.active, slides: recovered.slides }
    }
    const selected = initial ?? blankSlide(section)
    return { active: selected.id, slides: initial ? original : [...original, selected] }
  })
  const [frame, setFrame] = useState<Frame>(() => recovered
    ? { active: recovered.active, slides: recovered.slides } : start)
  const past = useRef<Frame[]>(recovered && opened.length
    ? [{ slides: opened, active: opened.find(s => s.id === recovered.active)?.id ?? opened[0].id }] : [])
  const future = useRef<Frame[]>([])
  const last = useRef<{ key?: Group; linked?: boolean; time: number }>({ time: 0 })
  const { active, slides } = frame
  const selected = slides.find(item => item.id === active)!
  const batchSelection = useGridSelection(slides, selected)
  const similar = useSimilarSlides(slides, selected, batchSelection.ids.size > 0, fixed ? undefined : presentationId)
  // Подгонка при открытии не помечает библиотеку изменённой.
  const material = fixed || selected.kind !== 'song' ? selected : similar.read(selected).frame
  const changes = useMemo(() => {
    const baseline = new Map(saved.map(s => [s.id, s]))
    const ids = new Set<string>()
    const current = new Set(slides.map(s => s.id))
    const order = saved.filter(s => current.has(s.id))
    let at = 0
    slides.forEach(s => {
      const old = baseline.get(s.id)
      if (!old || s.id !== order[at++].id || (s !== old && !sameSlide(s, old))) ids.add(s.id)
      baseline.delete(s.id)
    })
    for (const id of baseline.keys()) ids.add(id)
    return ids
  }, [saved, slides])

  function focus(id: string) {
    last.current = { time: 0 }
    setFrame({ slides, active: id })
  }

  function continuing(key: Group | undefined, time: number) {
    return !!key && key === last.current.key && last.current.linked === similar.enabled &&
      (typeof key !== 'string' || time - last.current.time <= 700)
  }

  function commit(next: Slide[], id = active, key?: Group, time = Date.now()) {
    if (!continuing(key, time)) {
      past.current = [...past.current.slice(-79), frame]
    }
    last.current = { key, time, linked: similar.enabled }
    future.current = []
    setFrame({ slides: next, active: id })
  }

  function retitle(before: Slide, after: Slide) {
    if (before.song_id && before.text !== after.text && before.title === titleFrom(before.text)) {
      const title = titleFrom(after.text)
      if (title) return { ...after, title }
    }
    return after
  }

  function record(next: { section: string; material: Slide }, key?: Group) {
    const changed = { ...next.material, section: next.section }
    const layout = changed.style?.composition
    if (layout && changed.kind !== 'song') {
      const additional = layout.additional.map((box, i) => {
        if (!box.field) return box
        const old = selected.style?.composition?.additional[i]
        if (old?.field === box.field && box.text !== old.text) changed[box.field] = box.text
        const text = changed[box.field]
        return { ...box, text, runs: rebaseRuns(box.runs, box.text, text) }
      })
      changed.style = { ...changed.style!, composition: { ...layout, additional } }
    }
    if (selected.reprise && selected.style?.composition?.additional.length !== changed.style?.composition?.additional.length) {
      changed.reprise = undefined
    }
    if (sameSlide(changed, selected)) return
    const time = Date.now()
    const base = continuing(key, time) ? past.current.at(-1)?.slides ?? slides : slides
    const index = slides.indexOf(selected)
    const before = base === slides ? material : fixed || base[index].kind !== 'song' ? base[index] : similar.read(base[index]).frame
    const nextSlides = replaceSlide(slides, selected, changed)
    const deck = similar.sync(before, changed, nextSlides, base, key)
    commit(deck, active, key, time)
  }

  function replaceSlide(deck: Slide[], selected: Slide, changed: Slide) {
    const textChanged = selected.text !== changed.text
    const second = changed.style?.composition?.additional[0]?.text
    const pairChanged = second !== undefined && second !== selected.style?.composition?.additional[0]?.text
    return deck.map(s => {
      if (s.id === selected.id) return retitle(s, changed)
      if (!changed.reprise || s.reprise !== changed.reprise || !s.style?.composition) return s
      let result = textChanged ? { ...s, ...editObject(s, 0, { text: changed.text }, fixed) } : s
      if (pairChanged && s.style.composition.additional.length) {
        result = { ...result, ...editObject(result, 1, { text: second }, fixed) }
      }
      return retitle(s, result)
    })
  }

  function place(moving: string, anchor: string, after: boolean) {
    const source = slides.find(s => s.id === moving)
    const next = slides.filter(s => s.id !== moving)
    const index = next.findIndex(s => s.id === anchor)
    if (!source || index < 0) return
    next.splice(index + Number(after), 0, source)
    if (next.some((s, i) => s !== slides[i])) commit(next)
  }

  function travel(redo: boolean) {
    const source = redo ? future.current : past.current
    const target = redo ? past.current : future.current
    const next = source.pop()
    if (!next) return
    last.current = { time: 0 }
    target.push(frame)
    setFrame(next)
    return next.active
  }

  function confirm(result: Slide[]) {
    last.current = { time: 0 }
    setSaved(result)
    setFrame({ slides: result, active })
  }

  function setLinked(enabled: boolean) {
    last.current = { time: 0 }
    similar.toggle(enabled)
  }

  return { similar, batchSelection, setLinked, saved, slides, selected, changes, draft: { section: selected.section, material },
    dirty: changes.size > 0 && (initial !== null || slides !== start.slides || saved !== opened), canUndo: !!past.current.length, canRedo: !!future.current.length,
    travel, record, replaceSlide, confirm, focus, commit, place }
}
