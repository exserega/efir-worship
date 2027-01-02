import type { Slide } from '../../protocol'
import { normalized } from '../catalog/songMatches.ts'

type Found = { kind:string; match?:number; sample?:string; term?:string }

function texts(slide:Slide) {
  return [slide.text, ...(slide.style?.composition?.additional ?? []).map(box => box.text),
    ...Object.values(slide.languages?.phrase.texts ?? {})].map(normalized)
}

// Песня, найденная по названию, открывается с начала, а найденная по строке — на слайде с этой строкой.
export function foundSlide(slides:Slide[], hit:Found, query:string):string|undefined {
  if (hit.kind === 'presentation') return slides[hit.match ?? -1]?.id
  if (hit.kind !== 'song' || !hit.sample) return
  const phrase = normalized(query)
  const words = new Set([...phrase.split(' '), ...(hit.term ?? '').split(' ')].filter(Boolean))
  let best:string|undefined
  let most = 0
  for (const slide of slides) {
    if (slide.disabled) continue
    const score = Math.max(...texts(slide).map(text => {
      if (text.includes(phrase)) return words.size+1
      const own = new Set(text.split(' '))
      return [...words].filter(word => own.has(word)).length
    }))
    if (score > most) { best = slide.id; most = score }
  }
  return best
}
