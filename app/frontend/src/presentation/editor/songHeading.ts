// Названия из словаря Agape Worship и обозначения из русских, казахских и английских песен.
// Ключ не содержит разделителей. Значение — короткая подпись для списка слайдов.
const names = [
  'Куплет', 'Строфа', 'Запев', 'Строка', 'Припев', 'Рефрен', 'Хор', 'Хорус',
  'Бридж', 'Мостик', 'Мост', 'Переход', 'Связка', 'Прич',
  'Интро', 'Вступление', 'Открытие', 'Вставка',
  'Аутро', 'Окончание', 'Финал', 'Концовка', 'Завершение',
  'Соло', 'Инструментал', 'Проигрыш', 'Инстр',
  'Предприпев', 'Прехорус', 'Подготовка', 'Постприпев',
  'Тег', 'Кода', 'Повтор', 'Эхо', 'Интерлюдия', 'Пауза', 'Промежуток',
  'Шумақ', 'Қайырма', 'Қайырмасы', 'Кіріспе', 'Көпір', 'Қорытынды',
  'Приспів', 'Передприспів', 'Міст', 'Вступ', 'Програш', 'Кінцівка',
  'Verse', 'Chorus', 'Refrain', 'Bridge', 'Intro', 'Outro', 'Ending', 'Solo',
  'Pre Chorus', 'Post Chorus', 'Interlude', 'Instrumental', 'Tag', 'Coda',
  'Vamp', 'Break', 'Turnaround', 'Reprise',
]

const markers = new Map(names.map(name => [name.toLowerCase().replaceAll(' ', ''), name]))
markers.set('предхорус', 'Предприпев')
markers.set('тэг', 'Тег')
markers.set('бриджик', 'Бридж')
const variants = new Map([
  ['моста', 'Мост'], ['куплета', 'Куплет'], ['припева', 'Припев'],
  ['бриджа', 'Бридж'], ['предприпева', 'Предприпев'], ['проигрыша', 'Проигрыш'],
])
const maxLength = Math.max(...Array.from(markers.keys(), word => word.length))
const similar: Record<string, string> = {
  a: 'а', c: 'с', e: 'е', k: 'к', m: 'м', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у', b: 'в', h: 'н',
}
const latin = Object.fromEntries(Object.entries(similar).map(([a, b]) => [b, a]))

function lookup(word: string) {
  if (!/[a-z]/.test(word) || !/[а-я]/.test(word)) return markers.get(word)
  // При копировании встречается, например, латинская C в слове СОЛО.
  return markers.get(word.replace(/[a-z]/g, c => similar[c] ?? c))
    ?? markers.get(word.replace(/[а-я]/g, c => latin[c] ?? c))
}

function number(word?: string) {
  if (!word) return ''
  if (/^\d{1,3}$/.test(word)) return String(Number(word))
  return /^(?:x{1,3}|x{0,3}(?:iv|ix|v?i{1,3}|v))$/.test(word) ? word.toUpperCase() : ''
}

// Сравниваем целые группы букв, чтобы «хор» не срабатывал в «хорошо».
// Берём самое длинное совпадение, в том числе «ПРЕД /// ПРИПЕВ» и «П.Р.И.П.Е.В».
function matchAt(tokens: string[], start: number) {
  let hit: { name: string; end: number } | undefined
  let word = ''
  for (let i = start; i < tokens.length; i++) {
    const part = tokens[i]
    if (word.length + part.length > maxLength || /^\d/.test(part)) break
    word += part
    const name = lookup(word)
    if (name) hit = { name, end: i + 1 }
  }
  return hit
}

function heading(text: string) {
  // x2 — пометка исполнения, не номер раздела. «1-й куплет» даёт «1 Куплет».
  const clean = text.replaceAll('№', ' ').normalize('NFKC').toLowerCase().replace(/[\p{Cf}\u0301]/gu, '')
    .replace(/[xх×]\s*\d+(?![\d\p{L}])|\d+\s*(?:[xх×]|раза?)(?![\d\p{L}])/gu, ' ')
    .replace(/(\d)\s*[-–—]?\s*(?:й|ый|ий|ой)(?!\p{L})/gu, '$1 ')
  const tokens: string[] = clean.match(/\p{L}+|\d+/gu) ?? []
  for (let i = 0; i < tokens.length; i++) {
    const before = number(tokens[i - 1])
    if (tokens[i] === 'вариант' && before) {
      const name = variants.get(tokens[i + 1]) ?? markers.get(tokens[i + 1])
      if (name) return before + ' ' + name
    }
    const hit = matchAt(tokens, i)
    if (!hit) continue
    if (before) return before + ' ' + hit.name
    const after = number(tokens[hit.end])
    return after ? hit.name + ' ' + after : hit.name
  }
  if (/^\d+[.)]$/.test(clean)) return 'Куплет ' + parseInt(clean)
  // Оператор может задать своё название, например [Слова ведущего].
  return text.match(/^\[([^\]]{1,100})\]\s*:?$/u)?.[1]
    .replace(/[^\p{L}\d]+/gu, ' ').trim() ?? ''
}

// Строка с буквами песни рядом с аккордами остаётся нетронутой.
const chord = /^[A-GH][#b♯♭]?(?:maj|min|dim|aug|sus|add|m|M)?\d*(?:sus\d+|add\d+)?$/
function onlyChords(text: string) {
  const notes = text.split(/[\s,|/\\:()[\]]+/u).filter(Boolean)
  if (!notes.length || (notes.length === 1 && notes[0].length === 1)) return false
  return notes.every(note => chord.test(note))
}

// В Agape строки с аккордами могут содержать тире и кириллические двойники нот.
// Упоминание «хор» или «эхо» внутри фразы сохраняем в тексте.
function agapeHeading(text:string) {
  return text.length <= 55 && (/[:[\]]/.test(text) ||
    /^(?:[\d.\s]+)?(?:[а-яёa-zіқұүңәһөғ]+)(?:[- ](?:припев|chorus|каз|вариант))?(?:[\s\dхx()IV-]*)$/iu.test(text))
}

export function songRows(input: string, agape = false) {
  return input.split(/\r\n?|\n|\u2028|\u2029/u).map(raw => {
    const text = raw.trim().replace(/\\+$/u, '').trim()
    // Одиночное тире оставляем для пропуска в переводе.
    if (!/[\p{L}\p{N}]/u.test(text) && !/^[-—]$/.test(text)) return { kind: 'break' as const }
    const notation = agape ? text.replace(/[–—-]/g,' ').replace(/Е/g,'E').replace(/А/g,'A') : text
    if (onlyChords(notation) || agape && /^[-–—| ]+[A-GH][\s|]*$/.test(text) || agape && /^\(?повтор\s+[\d–-]+\s+раза?\)?$/iu.test(text))
      return { kind: 'chords' as const }
    if (agape && !agapeHeading(text)) return {kind:'line' as const,text}
    const name = heading(text)
    if (name) return { kind: 'heading' as const, name }
    return { kind: 'line' as const, text }
  })
}
