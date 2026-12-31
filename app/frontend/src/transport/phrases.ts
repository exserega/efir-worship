import { api, json } from './http'
import type { PhrasesV1 } from '../presentation/languages/types'

export type Source = Partial<PhrasesV1> & {writable:boolean; stale?:boolean; text?:string; songId?:string}
const route = (id:string)=>'/api/catalog/translations/'+encodeURIComponent(id)
export function readPhrases(id:string) {
  return api<Source>(route(id))
}
export function sendPhrases(id:string, source:PhrasesV1) {
  return api<{revision:number}>(route(id),json(source))
}
