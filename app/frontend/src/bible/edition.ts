import { language } from '../i18n.ts'

export function remember(name?: string) {
  try {
    const key = 'efir.manual.translation'
    if (name !== undefined) localStorage.setItem(key, name)
    return localStorage.getItem(key) || ''
  } catch { return '' }
}

// Без выбора оператора берём перевод на языке пульта или, для речи, на языке проповеди.
export function preferredEdition(chosen = '', versions?: string[], spoken: string = language) {
  const standard = spoken === 'en' ? 'Berean Standard Bible (BSB)' : 'Синодальный перевод'
  return [chosen, remember(), standard].find(name => name && (!versions || versions.includes(name))) || versions?.[0] || ''
}

// Стих по речи. Перевод, который выбран, показан или запомнен для языка проповеди, не подменяем.
// Без выбора подойдёт издание, в котором этот стих есть.
export function spokenEdition(chosen: (string | undefined)[], installed: string[], found: string[], spoken: string) {
  return [...chosen, remember()].find(name => name && installed.includes(name)) ?? preferredEdition('', found, spoken)
}
