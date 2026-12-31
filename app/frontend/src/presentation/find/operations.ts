import type { LibraryOperation, LibraryView } from '../libraryProtocol'
import { prepareEntry } from '../catalog/search'
import { layoutEntries } from '../catalog/layout'
import { mediaEntry } from '../PlanPlayback'
import type { Hit } from './results'

export type Intent = 'open' | 'next' | 'append'

export async function operation(hit:Hit, intent:Intent, library:LibraryView, scope:string):Promise<LibraryOperation> {
  const plan_id = library.plan_id
  if (hit.kind === 'plan') return {kind:'select_plan',plan_id:hit.id}
  const index = library.items.findIndex(i => i.id === library.item_id)
  const before = intent === 'next' && index >= 0 ? library.items[index+1]?.id : undefined
  if (hit.kind === 'file') return {kind:'add_extra',plan_id,extra:mediaEntry(hit.file),before}
  if (hit.kind === 'presentation' && intent === 'open') {
    return {kind:'open_presentation',presentation_id:hit.id}
  }
  const entry = hit.kind === 'song' ? prepareEntry(hit.song) : {presentation:hit.id}
  const entries = await layoutEntries([entry])
  return {kind:'catalog_add',mode:intent === 'open' ? 'open' : 'append',plan_id,scope,entries,before}
}
