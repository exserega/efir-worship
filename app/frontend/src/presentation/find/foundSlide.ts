import type { Slide } from '../../protocol'
import { queryForms, songWords } from '../catalog/songMatches.ts'

type Found = { kind:string; match?:number; sample?:string; term?:string }

function texts(slide:Slide) {
  return [slide.text, ...(slide.style?.composition?.additional ?? []).map(box => box.text),
    ...Object.values(slide.languages?.phrase.texts ?? {})]
}

// Песня, найденная по названию, открывается с начала, а найденная по строке — на слайде с этой строкой.
export function foundSlide(slides:Slide[], hit:Found, query:string):string|undefined {
  if (hit.kind === 'presentation') return slides[hit.match ?? -1]?.id
  if (hit.kind !== 'song' || !hit.sample) return
  const phrases = queryForms(query)
  const words = new Set([...phrases, hit.term ?? ''].flatMap(phrase => phrase.split(' ')).filter(Boolean))
  let best:string|undefined
  let most = 0
  for (const slide of slides) {
    if (slide.disabled) continue
    const score = Math.max(...texts(slide).map(text => {
      const {key,parts,tokens} = songWords(text)
      if (phrases.some(phrase => key.includes(phrase) || parts.includes(phrase))) return words.size+1
      return [...words].filter(word => tokens.has(word)).length
    }))
    if (score > most) { best = slide.id; most = score }
  }
  return best
}
