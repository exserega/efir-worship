import type { Material, Verse } from '../protocol'
import type { Line } from '../transport/bible'

export type Place = {translation:string; reference:string; parallel_translation?:string}
export function locate(place:Place) {
  const match = /^(.+?)\s+(\d+):(\d+)(?:[–-](\d+))?$/.exec(place.reference.split(' · ')[0])
  if (!match) return
  return {book:match[1], chapter:Number(match[2]), first:Number(match[3]), last:Number(match[4] ?? match[3])}
}

export function combine(rows:Line[], first:number, last:number):Verse | undefined {
  const group = rows.filter(v => v.number >= first && v.number <= last)
  if (!group.length || group.length !== last - first + 1) return
  const start = group[0]
  return {
    reference:start.reference + (first === last ? '' : '–' + last),
    translation:start.translation, text:group.map(v => v.text).join('\n'),
    parallel_translation:start.parallel_translation,
    parallel_text:start.parallel_translation ? group.map(v => v.parallel_text).join('\n') : undefined,
  }
}

// Стихи главы, которые сейчас в программе. Показанный диапазон отмечает каждый свой стих.
export function programVerses(rows:Line[], program?:Material | null) {
  if (program?.kind !== 'scripture' || !program.translation) return
  const place = locate({reference:program.reference, translation:program.translation})
  const verse = place && combine(rows,place.first,place.last)
  if (!place || !verse || verse.reference !== program.reference.split(' · ')[0] || verse.translation !== program.translation ||
    (verse.parallel_translation ?? '') !== (program.parallel_translation ?? '')) return
  const {first,last} = place
  // Длинный стих показывают частями, поэтому полный текст сверяем только у диапазона.
  if (first !== last && (verse.text !== program.text || (verse.parallel_text ?? '') !== (program.parallel_text ?? ''))) return
  return {first,last}
}
