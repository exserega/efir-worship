import { uiText } from '../../i18n.ts'
import type { Slide } from '../../protocol'
import type { Cut } from './songBreaks'
import type { Template } from './songTemplate'

export interface SongInput {
  input: string
  translation: string
  paired: boolean
  pair: number
  count: number
  replace: boolean
  mode: string
  font: string
  size: string
  preset: Template | null
  cuts?: Cut[]
}

export interface Draft {
  id: string
  presentation: string
  updated: number
  before: Slide[]
  slides: Slide[]
  active: string
  song?: SongInput
}

const store = 'drafts'
let connection: Promise<IDBDatabase> | undefined

function database() {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('efir-editor', 1)
      request.onupgradeneeded = () => {
        const table = request.result.createObjectStore(store, { keyPath: 'id' })
        table.createIndex('presentation', 'presentation')
      }
      request.onerror = request.onblocked = () => reject(new Error(uiText("Не удалось открыть черновики")))
      request.onsuccess = () => {
        const db = request.result
        db.onclose = () => { connection = undefined }
        db.onversionchange = () => { db.close(); connection = undefined }
        resolve(db)
      }
    })
    connection.catch(() => { connection = undefined })
  }
  return connection
}

// Дожидаемся фиксации всей транзакции, включая возможный отказ из-за нехватки места.
async function write(change: (table: IDBObjectStore) => void) {
  const db = await database()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite', { durability: 'strict' })
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? new Error(uiText("Черновик уже открыт в другом окне")))
    change(tx.objectStore(store))
  })
}

export function saveDraft(value: Draft) {
  return write(table => table.put(value))
}

export function clearDraft(id: string) {
  return write(table => table.delete(id))
}

// ID принадлежит только одному сеансу редактора. Перенос при восстановлении
// не позволяет двум окнам перезаписывать одну и ту же локальную запись.
export function takeDraft(value: Draft, newId?: string) {
  return write(table => {
    const previous = table.get(value.id)
    previous.onsuccess = () => {
      if (previous.result?.updated !== value.updated) return table.transaction.abort()
      if (newId) table.put({ ...value, id: newId })
      table.delete(value.id)
    }
  })
}

const lockName = (id: string) => 'efir-editor-' + id

export function markOpen(id: string) {
  if (!navigator.locks) return
  let finish: () => void
  const lifetime = new Promise<void>(resolve => { finish = resolve })
  void navigator.locks.request(lockName(id), () => lifetime).catch(() => {})
  return () => finish()
}

function validSlides(slides: Slide[]) {
  return Array.isArray(slides) && slides.length <= 300 && slides.every(s => s &&
    [s.id, s.text, s.title, s.section, s.kind].every(field => typeof field === 'string') &&
    (!s.style?.composition || (s.style.composition.primary && Array.isArray(s.style.composition.additional))))
}

export async function availableDrafts(presentation: string) {
  const db = await database()
  const rows = await new Promise<Draft[]>((resolve, reject) => {
    const read = db.transaction(store).objectStore(store).index('presentation').getAll(presentation)
    read.onsuccess = () => resolve(read.result)
    read.onerror = () => reject(read.error)
  })
  const locks = rows.length && navigator.locks ? (await navigator.locks.query()).held : []
  const available = rows.filter(row => !locks?.some(lock => lock.name === lockName(row.id)))
  const drafts = available.filter(row => validSlides(row.before) && validSlides(row.slides) &&
    row.slides.some(s => s.id === row.active) && Number.isFinite(row.updated))
  return { drafts: drafts.sort((a, b) => b.updated - a.updated), damaged: drafts.length !== available.length }
}
