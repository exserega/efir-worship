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
  'Приспів', 'Передприспів', 'Заспів', 'Міст', 'Вступ', 'Програш', 'Кінцівка',
  'Verse', 'Chorus', 'Refrain', 'Bridge', 'Intro', 'Outro', 'Ending', 'Solo',
  'Pre Chorus', 'Post Chorus', 'Interlude', 'Instrumental', 'Tag', 'Coda',
  'Misc', 'Vamp', 'Break', 'Turnaround', 'Reprise',
]

const markers = new Map(names.map(name => [name.toLowerCase().replaceAll(' ', ''), name]))
markers.set('предхорус', 'Предприпев')
markers.set('преприпев', 'Предприпев')
markers.set('тэг', 'Тег')
markers.set('verses', 'Verse')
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

function normalized(text: string) {
  // x2 — пометка исполнения, не номер раздела. «1-й куплет» даёт «1 Куплет».
  return text.replaceAll('№', ' ').normalize('NFKC').toLowerCase().replace(/[\p{Cf}\u0301]/gu, '')
    .replace(/[xх×]\s*\d+(?![\d\p{L}])|\d+\s*(?:[xх×]|раза?)(?![\d\p{L}])/gu, ' ')
    .replace(/(\d)\s*[-–—]?\s*(?:й|ый|ий|ой)(?!\p{L})/gu, '$1 ')
}

// С этими словами рядом название остаётся заголовком: «Last chorus», «Припев все». Любое другое слово делает строку
// словами песни: «Break every chain».
const beside = new RegExp('^(?:' + [
  'one|two|three|four|five|first|second|third|fourth|last|final|double|half|repeat|again|once|twice|times?|no|and|bars?',
  'all|everyone|together|men|women|leader|choir|band|congregation|guitar|piano|drums|softly|quietly|louder',
  'один|два|три|четыре|пять|(?:перв|втор|четв[её]рт|пят)(?:ый|ой|ая|ое|ые)|трет(?:ий|ья|ье|ьи)|последн(?:ий|яя|ее|ие)',
  'повтор(?:ить|яется)?|ещ[её]|снова|раза?|дважды|и|тихо|тише|громко|громче|медленно|быстро',
  'все|вместе|муж|жен|мужчины|женщины|ведущий|солист(?:ка|ы)?|группа|зал',
  'бірінші|екінші|үшінші|төртінші|соңғы|рет|қайтала|барлығы|бәрі',
  'перший|другий|третій|четвертий|останній|двічі|рази|разом|всі',
].join('|') + ')$')
// «Мост — это Ты» может быть строкой песни. С номером или у этих разделов тире отделяет слова от заголовка.
const plain = /\d|^(?:Куплет|Припев|Предприпев|Қайырма|Шумақ|Приспів|Verse|Chorus|Pre Chorus)$/

function heading(text: string, loose = false) {
  const bracketed = text.match(/^\[([^\]]{1,100})\]\s*:?$/u)
  let clean = normalized(text)
  const strict = !loose && !bracketed
  if (strict) {
    // Украшения вокруг названия ничего не значат: «...(куплет 2)...» и «— Припев —».
    clean = clean.replace(/^[^\p{L}\d()]+|[^\p{L}\d():.]+$/gu, '')
      .replace(/^\((.*)\)[\s.]*(:?)$/u, '$1$2').replace(/\([^()]*\)\s*(?=:?$)/u, '')
      .replace(/\d+\s*р\.?(?!\p{L})/gu, ' ')
      .replace(/^(\d+)(?:\)|[-–—]?(?:st|nd|rd|th|я|ая|е|ое|ье|ья|ші|шы)(?!\p{L}))(?=.)/u, '$1 ')
      .replace(/(\d)[a-dа-г](?!\p{L})/gu, '$1 ')
    if (/[()]/.test(clean) && !/^\d+\)$/.test(clean)) return ''
  }
  const tokens: string[] = clean.match(/\p{L}+|\d+/gu) ?? []
  const colon = clean.endsWith(':') && clean.indexOf(':') === clean.length - 1
  let label = ''
  for (let i = 0; i < tokens.length; i++) {
    const before = number(tokens[i - 1])
    if (tokens[i] === 'вариант' && before) {
      const name = variants.get(tokens[i + 1]) ?? markers.get(tokens[i + 1])
      if (name) {
        label ||= before + ' ' + name
        i++
        continue
      }
    }
    const hit = matchAt(tokens, i)
    if (!hit) {
      if (strict && !number(tokens[i]) && !beside.test(tokens[i]) && !variants.has(tokens[i])) return ''
      continue
    }
    const after = number(tokens[hit.end])
    label ||= before ? before + ' ' + hit.name : after ? hit.name + ' ' + after : hit.name
    if (!strict || (colon && (i === 0 || i === 1 && before) && tokens.length-hit.end <= 3)) return label
    i = hit.end - 1
  }
  if (label) return label
  if (/^\d+[.)]$/.test(clean)) return 'Куплет ' + parseInt(clean)
  // Оператор может задать своё название, например [Слова ведущего].
  return bracketed?.[1]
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

const lineBreak = /\r\n?|\n|\u2028|\u2029/gu
export const gap = /^[\s\p{Cf}\p{M}]*$/u

export function* songLines(input:string) {
  let start = 0
  for (const match of input.matchAll(lineBreak)) {
    yield {text:input.slice(start,match.index),start,finished:true}
    start = match.index + match[0].length
  }
  yield {text:input.slice(start),start,finished:false}
}

export function section(text: string) {
  const name = heading(text)
  if (name) return {name}
  const colon = text.match(/^([^:]+):\s*(.+)$/u)
  const inline = colon ?? text.match(/^(.+?)\s[-–—]\s+(.+)$/u)
  if (inline) {
    const prefix = heading(inline[1].trim())
    if (prefix && (colon || plain.test(prefix))) return {name:prefix, lyric:inline[2]}
  }
}

export function songTitle(input:string) {
  let title = '', separated = false
  for (const line of songLines(input)) {
    if (!line.finished) return
    const text = line.text.trim()
    if (gap.test(text)) {
      if (title) separated = true
    } else if (!title) {
      if (section(text)) return
      title = text
    } else {
      if (separated && section(text)) return {title, text:input.slice(line.start)}
      return
    }
  }
}

type SongRow = {kind:'break'} | {kind:'chords'} | {kind:'heading'; name:string} | {kind:'line'; text:string}

export function songRows(input: string, agape = false) {
  return input.split(lineBreak).flatMap<SongRow>(raw => {
    const text = raw.trim().replace(/\\+$/u, '').trim()
    // Одиночное тире оставляем для пропуска в переводе.
    if (!/[\p{L}\p{N}]/u.test(text) && !/^[-—]$/.test(text)) return { kind: 'break' as const }
    const notation = agape ? text.replace(/[–—-]/g,' ').replace(/Е/g,'E').replace(/А/g,'A') : text
    if (onlyChords(notation) || agape && /^[-–—| ]+[A-GH][\s|]*$/.test(text) || agape && /^\(?повтор\s+[\d–-]+\s+раза?\)?$/iu.test(text))
      return { kind: 'chords' as const }
    if (agape && !agapeHeading(text)) return {kind:'line' as const,text}
    const part = agape ? {name:heading(text,true)} : section(text)
    if (part?.name) {
      const row = { kind:'heading' as const, name:part.name }
      return part.lyric ? [row, {kind:'line',text:part.lyric}] : row
    }
    return { kind: 'line' as const, text }
  })
}
