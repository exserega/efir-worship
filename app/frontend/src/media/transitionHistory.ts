import { transitions } from './options'

export type Effect = keyof typeof transitions
type Group = 'recent' | 'favorites'

export function savedEffects(group: Group): Effect[] {
  try {
    const saved = JSON.parse(localStorage.getItem('efir.transitions.' + group) || '[]')
    return saved.filter((v: string) => Object.hasOwn(transitions, v))
  } catch { return [] }
}

export function remember(group: Group, items: Effect[]) {
  try {
    localStorage.setItem('efir.transitions.' + group, JSON.stringify(items))
  } catch { /* При запрете локального хранилища выбор перехода по-прежнему доступен. */ }
}

export function recentEffect(id: Effect) {
  remember('recent', [id, ...savedEffects('recent').filter(value => value !== id)].slice(0, 4))
}
