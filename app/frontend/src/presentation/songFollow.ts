import { heardWords } from './englishLyrics.ts'
import type { Slide } from '../protocol'
import type { Suggestion } from './songRecommendation'

const enough = 3
const settle = 2500
// Столько тишины обрывает фразу в useSongGuide.
export const restart = 4500

export interface FollowMemory {
  // Слова, услышанные к последней смене слайда. По ним сменить его ещё раз нельзя.
  heard: string
  // Время этой смены и распознанного фрагмента, который её вызвал.
  time: number
}

// Align full forms and contractions, but count a contraction only once.
// Otherwise a two-word utterance such as "we're ready" could advance a slide.
function count(words: ReturnType<typeof heardWords>) {
  return words.filter(item => item.first).length
}

// Новая расшифровка продолжает прежнюю, но её начало могло быть отрезано, а отдельные слова уточнены.
// Ищем самое длинное наложение. Без него возвращаем undefined: фраза началась заново.
export function newWords(heard: string, before: string) {
  const now = heardWords(heard)
  const old = heardWords(before)
  if (!old.length) return count(now)
  for (let size = Math.min(old.length, now.length); size > 0; size--) {
    const tail = old.slice(-size)
    const same = tail.filter(({word}, i) => word === now[i].word).length
    if (same >= size * .7) return count(now.slice(size))
  }
}

/**
 * Куда вести показ. Только соседний слайд песни и только по точно распознанным словам.
 * Последние слова слайда открывают следующий заранее, чтобы зал не ждал строку.
 */
export function followTarget(slides: Slide[], shown: string, match: Suggestion, memory: FollowMemory) {
  const { data, held, approximate, local, time, heard } = match
  if (!local || held || approximate || time <= memory.time) return
  if (data.tied > data.hits.length) return
  const hits = data.hits.slice(0, data.tied)
  if (!hits.length || hits[0].exact_words < enough) return
  if (count(heardWords(heard).slice(-hits[0].exact_words)) < enough) return
  // A repeated chorus can follow the current slide. Different lines with the
  // same ending cannot decide an automatic transition.
  if (hits.length > 1 && hits.some(hit => hit.excerpt !== hits[0].excerpt || hit.remaining !== hits[0].remaining)) return
  const fresh = newWords(heard, memory.heard) ?? (time - memory.time > restart ? enough : 0)
  if (fresh < enough) return
  const active = slides.filter(slide => !slide.disabled)
  const at = active.findIndex(slide => slide.id === shown)
  if (at < 0) return
  const sibling = (step: number) => {
    const slide = active[at + step]
    return slide?.kind === 'song' && slide.song_id === active[at].song_id ? slide.id : undefined
  }
  const find = (id?: string) => id ? hits.find(hit => hit.slide_id === id) : undefined
  const here = find(shown)
  if (here) return here.remaining === 0 ? sibling(1) : undefined
  if (find(sibling(1))) return sibling(1)
  // Возврат нужен при повторе. Окончание только что спетого слайда им не считается.
  const back = find(sibling(-1))
  if (back && (back.remaining ?? 0) >= 2 && time - memory.time > settle) return sibling(-1)
}
