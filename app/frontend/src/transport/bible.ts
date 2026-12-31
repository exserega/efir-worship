import type { Verse } from '../protocol'
import type { Passage } from '../presentation/libraryProtocol'
import { api, json } from './http'

export function translations(signal: AbortSignal) {
  return api<string[]>('/api/bible/translations', { signal })
}

export function searchBible(text: string, translation: string, signal: AbortSignal) {
  const params = new URLSearchParams({ q: text })
  if (translation) params.set('translation', translation)
  return api<Verse[]>('/api/bible/search?' + params, { signal })
}

type ImportResult = { translation: string } & ({ count: number } | { exists: true })

export function importBible(data: unknown, replace = false) {
  const params = new URLSearchParams({ replace: String(replace) })
  if (data instanceof File) {
    params.set('filename', data.name)
    return api<ImportResult>('/api/bible/module?' + params, { method: 'POST', body: data })
  }
  return api<ImportResult>('/api/bible/import?' + params, json(data))
}

export type ReferenceItem = {source:string; reference:string; text:string} & (
  | (Omit<Passage,'title'> & {problem:null})
  | {problem:string; book:string|null; chapter:number; first:number|null; last:number|null}
)

export function references(text:string, translation:string, parallel:string | undefined, signal:AbortSignal) {
  return api<{items:ReferenceItem[]}>('/api/bible/references', {...json({text,translation,parallel}),signal})
}

export type Book = {name:string; short:string; index:number; chapters:number[]}
export type Line = Verse & {number:number}

export function books(translation:string, signal:AbortSignal) {
  return api<Book[]>('/api/bible/books?' + new URLSearchParams({translation}), {signal})
}

export function chapter(translation:string, book:string, number:number, signal:AbortSignal) {
  const params = new URLSearchParams({translation, book, chapter:String(number)})
  return api<Line[]>('/api/bible/chapter?' + params, {signal})
}
