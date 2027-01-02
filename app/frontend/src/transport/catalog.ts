import { uiText } from '../i18n.ts'
import { useEffect, useState } from 'react'
import { api } from './http'

export type Edition = { song:CatalogSong; label:string }
export type CatalogSong = {
  revisions?:{words:string;metadata:string;translations:number;arrangement:string|null}
  phrasesV1?:import('../presentation/languages/types').PhrasesV1
  stale_phrases?:boolean
  languages?:string[]
  search_texts?:Record<string,string>
  incomplete?:boolean
  manual?:boolean
  layout_key?:string
  editions?:Edition[]; slide_text?:string
  id:string; title:string; text:string; imported?:boolean; key?:string; chords?:string
  presentation?:string | null; version?:string; variant?:boolean; changed?:boolean
}
export type Setlist = {
  id:string; title:string; updated:string; events:string[]; archived:boolean
  items:{position_id?:string; song:string; order:number; key:string; attachments:string[]; unresolved:boolean}[]
}
export interface Catalog {
  groups?:{ key:string; label:string }[][]
  local:CatalogSong[]
  songs:CatalogSong[]
  lists:Setlist[]
  synced:string | null
  scope:string
  failed:boolean
  syncing:boolean
  configured:boolean
  generation:number
}

export function hasCatalog(data?:Catalog) {
  return !data || data.configured || !!data.synced || !!data.songs.length || !!data.lists.length
}

export function useCatalog(version:number | undefined) {
  const [data,set] = useState<Catalog>()
  const [error,report] = useState('')
  const [requested,wait] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    let timer:number
    let last = data
    async function load() {
      try {
        const query = last?.synced && last.generation === version
          ? '?since=' + encodeURIComponent(last.synced) + '&generation=' + last.generation : ''
        const result = await api<Catalog | (Pick<Catalog,'syncing'|'configured'|'failed'> & {unchanged:true})>(
          '/api/catalog' + query, {signal:controller.signal})
        if (controller.signal.aborted) return
        const value:Catalog = 'unchanged' in result ? {...last!, ...result} : result
        last = value
        set(value)
        report('')
        if (requested && !value.syncing && (value.synced !== data?.synced || value.failed)) wait(false)
        timer = window.setTimeout(load, value.syncing || requested ? 450 : 45000)
      } catch {
        if (!controller.signal.aborted) {
          report(uiText("Нет связи с пультом"))
          timer = window.setTimeout(load, 4000)
        }
      }

    }
    void load()
    return () => { controller.abort(); clearTimeout(timer) }
  }, [version, requested])
  async function refresh() {
    try {
      await api('/api/catalog/refresh', {method:'POST'})
      wait(true)
    } catch (e) { report((e as Error).message) }
  }
  return {data, error, requested, refresh}
}
