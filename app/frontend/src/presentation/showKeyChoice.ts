import { uiText } from '../i18n.ts'
import { useSyncExternalStore } from 'react'

export type ShowDirection = 'next' | 'previous'
export type ShowKeyPair = Record<ShowDirection, string>
type Note = { direction: ShowDirection; text: string; warn?: boolean }
type Choice = { keys: ShowKeyPair; picking?: ShowDirection; note?: Note }

export const usualKeys: ShowKeyPair = { next:'F9', previous:'F8' }
export const showCommands: Record<ShowDirection, string> = { next:uiText("Дальше"), previous:uiText("Назад") }

// Имена KeyboardEvent.key. Тот же список разрешает окно Windows в ShowKeys.cs.
const names: Record<string, string> = {
  ScrollLock: 'Scroll Lock', Pause: 'Pause',
  MediaTrackNext: 'Следующий трек', MediaTrackPrevious: 'Предыдущий трек',
  MediaPlayPause: 'Пуск и пауза', MediaStop: 'Стоп',
  AudioVolumeMute: 'Без звука', AudioVolumeDown: 'Тише', AudioVolumeUp: 'Громче',
  BrowserBack: 'Назад в браузере', BrowserForward: 'Вперёд в браузере', BrowserRefresh: 'Обновить страницу',
  BrowserStop: 'Остановить загрузку', BrowserSearch: 'Поиск', BrowserFavorites: 'Избранное', BrowserHome: 'Домой',
  LaunchMail: 'Почта', LaunchMediaPlayer: 'Проигрыватель',
  LaunchApplication1: 'Компьютер', LaunchApplication2: 'Калькулятор',
}
for (let number = 1; number <= 24; number++) if (number !== 2 && number !== 12) names['F' + number] = 'F' + number

export const keyName = (key: string) => Object.hasOwn(names, key) ? uiText(names[key]) : key
const allowed = (key: unknown): key is string => typeof key === 'string' && Object.hasOwn(names, key)

const modifiers = ['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'Fn', 'FnLock']
const typing = ['Enter', 'Tab', 'Backspace', 'Delete', 'Insert', 'Home', 'End', 'PageUp', 'PageDown',
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Dead', 'Process']

// Почему клавиша не подходит. Пустой ответ — подходит, undefined — ждём основную клавишу.
export function keyRefusal(event: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'shiftKey' | 'metaKey'>) {
  if (modifiers.includes(event.key)) return
  if (event.ctrlKey || event.altKey || event.shiftKey || event.metaKey)
    return uiText("Это сочетание. Нужна одна клавиша без Ctrl, Alt, Shift и Windows.")
  if (event.key.length === 1 || typing.includes(event.key))
    return uiText("Эта клавиша нужна для текста. Нажмите F-клавишу или клавишу со значком.")
  if (event.key === 'F2') return uiText("F2 в пульте открывает правку. Выберите другую клавишу.")
  if (event.key === 'F12') return uiText("F12 оставлена для Windows. Выберите другую клавишу.")
  return allowed(event.key) ? '' : uiText("Эту клавишу назначить нельзя. Выберите другую.")
}

export function readKeys(raw: string | null): ShowKeyPair {
  try {
    const saved = JSON.parse(raw ?? 'null')
    if (allowed(saved?.next) && allowed(saved.previous) && saved.next !== saved.previous)
      return { next:saved.next, previous:saved.previous }
  } catch { /* Повреждённую запись заменяют обычные клавиши. */ }
  return usualKeys
}

// Клавиша второй команды меняется с ней местами, чтобы одна клавиша не вела показ в обе стороны.
export function assignKey(keys: ShowKeyPair, direction: ShowDirection, key: string): ShowKeyPair {
  const other = direction === 'next' ? 'previous' : 'next'
  return { ...keys, [direction]:key, ...(keys[other] === key && { [other]:keys[direction] }) }
}

const storageKey = 'efir-show-keys'
const listeners = new Set<() => void>()
let choice: Choice = { keys:usualKeys }
try { choice = { keys:readKeys(localStorage.getItem(storageKey)) } } catch { /* Хранилище закрыто. */ }

function change(next: Choice) {
  choice = next
  listeners.forEach(refresh => refresh())
}

function subscribe(refresh: () => void) {
  listeners.add(refresh)
  return () => { listeners.delete(refresh) }
}

export const useShowKeyChoice = () => useSyncExternalStore(subscribe, () => choice)

function save(keys: ShowKeyPair, direction: ShowDirection, text: string) {
  let note: Note = { direction, text }
  try { localStorage.setItem(storageKey, JSON.stringify(keys)) }
  catch { note = { direction, warn:true, text:uiText("Не удалось сохранить выбор. Он действует до закрытия окна.") } }
  change({ keys, note })
}

export const pickShowKey = (direction: ShowDirection) => change({ keys:choice.keys, picking:direction })

export function stopPicking(text?: string) {
  if (choice.picking) change({ keys:choice.keys, note:text ? { direction:choice.picking, text, warn:true } : undefined })
}

export function refuseShowKey(text: string) {
  if (choice.picking) change({ ...choice, note:{ direction:choice.picking, text, warn:true } })
}

export function chooseShowKey(key: string) {
  const { keys, picking } = choice
  if (!picking || !allowed(key)) return
  const next = assignKey(keys, picking, key)
  const swapped = keys[picking] !== key && Object.values(keys).includes(key)
  save(next, picking, swapped ? uiText("Клавиши «Дальше» и «Назад» поменялись местами") : uiText("Назначена клавиша ") + keyName(key))
}

export const resetShowKeys = () => save(usualKeys, 'next', uiText("Возвращены F9 и F8"))
