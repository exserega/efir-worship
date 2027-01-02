import { languageKey, uiText } from '../i18n.ts'
import { api } from './http'

export type Values = Record<string, string>

// Черновики и недавний выбор остаются в окне. Остальные ключи «Эфира» считаются настройками.
const temporary = [languageKey, 'efir.translation.', 'efir.phrases.v1.', 'efir.transitions.', 'efir.audio.folder', 'efir-recent-colors',
  'efir-slide-transition-recent', 'efir-startup-applied']
const path = '/api/desk-settings'

export function transferable(key: string) {
  return /^efir[-.]/.test(key) && !temporary.some(prefix => key.startsWith(prefix))
}

export function readValues(store: Pick<Storage, 'length' | 'key' | 'getItem'>): Values {
  const values: Values = {}
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)!
    const value = transferable(key) ? store.getItem(key) : null
    if (value !== null && value.length <= 200_000) values[key] = value
  }
  return values
}

/** Второе открытое окно не теряет свои настройки: отправляем только изменённое здесь. */
export function mergeValues(saved: Values, before: Values, now: Values): Values {
  const next = { ...now, ...saved }
  for (const key of new Set([...Object.keys(before), ...Object.keys(now)])) {
    if (before[key] === now[key]) continue
    if (now[key] === undefined) delete next[key]
    else next[key] = now[key]
  }
  return next
}

const same = (a: Values, b: Values) => {
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every(key => a[key] === b[key])
}

const load = (signal?: AbortSignal) => api<{ values: Values }>(path, { signal }).then(result => result.values)

function put(values: Values) {
  return api(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ values }) })
}

function apply(values: Values) {
  for (const [key, value] of Object.entries(values)) if (transferable(key)) localStorage.setItem(key, value)
}

/** Новый профиль окна получает прежние настройки до первого кадра. Истина — страницу нужно открыть заново. */
export async function restoreDeskSettings() {
  try {
    if (Object.keys(readValues(localStorage)).length) return false
    apply(await load(AbortSignal.timeout(1500)))
    return Object.keys(readValues(localStorage)).length > 0
  } catch { return false }
}

export async function returnDeskSettings() {
  const values = await load()
  if (!Object.keys(values).length) throw new Error(uiText("Сохранённых настроек пока нет."))
  apply(values)
}

/** Сохраняет настройки рядом с базой, пока открыт пульт. */
export function keepDeskSettings() {
  let before: Values | undefined
  let busy = false
  async function sync() {
    if (busy) return
    busy = true
    try {
      const now = readValues(localStorage)
      if (!before || !same(before, now)) {
        const saved = await load()
        const next = mergeValues(saved, before ?? now, now)
        if (!same(saved, next)) await put(next)
        before = now
      }
    } catch { /* Повторим при следующей проверке. */ }
    finally { busy = false }
  }
  void sync()
  const timer = setInterval(() => void sync(), 3000)
  return () => clearInterval(timer)
}
