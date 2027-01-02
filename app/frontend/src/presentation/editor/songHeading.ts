import { uiText } from '../../i18n.ts'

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

// «Хор» сюда не входит: в песнях на два голоса так отмечают слова хора.
export const refrain = /^(?:(?:\d+|[IVX]+) )?(?:chorus|refrain|хорус|припев|рефрен|приспів|қайырма(?:сы)?)(?: (?:\d+|[IVX]+))?$/iu

// Этот раздел поют между куплетом и припевом.
export const lead = /^(?:(?:\d+|[IVX]+) )?(?:pre chorus|предприпев|прехорус|передприспів|подготовка)(?: |$)/iu

export function verseName(n: number) {
  return uiText("Куплет 1").replace('1', String(n))
}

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
      // В печатных сборниках пишут «Пр.:» и «2 куп.».
      .replace(/(?<!\p{L})(пр|куп)(?:\.|(?=:))/gu, (_, short) => short === 'пр' ? 'припев' : 'куплет')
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
  if (/^\d+[.)]$/.test(clean)) return verseName(parseInt(clean))
  // Оператор может задать своё название, например [Слова ведущего].
  return bracketed?.[1]
    .replace(/[^\p{L}\d]+/gu, ' ').trim() ?? ''
}

// Строка с буквами песни рядом с аккордами остаётся нетронутой.
const chord = /^[A-GH][#b♯♭]?(?:maj|min|dim|aug|sus|add|m|M)?\d*(?:sus\d+|add\d+)?$/
const count = /^(?:[xх×]\d+|\d+[xх×])$/iu
// «A» и «A-B-C» могут быть и словами песни.
const letters = /^[A-H](?:-[A-H])*$/
function onlyChords(text: string, agape = false) {
  const notation = agape ? text.replace(/Е/g,'E').replace(/А/g,'A') : text
  const notes = notation.split(/[\s,|/\\:()[\]–—-]+/u).filter(note => note && (agape || !count.test(note)))
  if (!notes.length || notes.length === 1 && notes[0].length === 1) return false
  return notes.every(note => chord.test(note) || !agape && /^N\.C\.?$/.test(note))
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
  function startsSection(text:string, start:number) {
    return section(text) || stanza.test(text) && songRows(input.slice(start))[0]?.kind === 'heading'
  }
  for (const line of songLines(input)) {
    if (!line.finished) return
    const text = line.text.trim()
    if (gap.test(text)) {
      if (title) separated = true
    } else if (!title) {
      if (startsSection(text,line.start)) return
      title = text
    } else {
      if (separated && startsSection(text,line.start)) return {title, text:input.slice(line.start)}
      return
    }
  }
}

export function songPaste(text: string, title: string, initial: string) {
  const found = songTitle(text)
  const key = (value: string) => value.trim().toLowerCase().replace(/[’‘ʼ]/g, "'")
  if (found && (!title.trim() || title === initial || key(title) === key(found.title))) return found
  return {title, text}
}

const times = '(?:[xх×]\\s*\\d{1,2}|\\d{1,2}\\s*(?:[xх×]|times?|раза?|р\\.?|рет)|twice|(?:two|three|four) times|дважды|трижды|(?:два|три|четыре) раза)'
const repeatMark = new RegExp('^[([]?\\s*(?:(?:repeat|повтор(?:ить|яется)?)(?:\\s+' + times + ')?|' + times + ')\\s*[)\\]]?[.!]?$', 'iu')
// bare — строка куплета без пометки «[Припев]» в конце.
type SongRow = {kind:'break'} | {kind:'chords'} | {kind:'heading'; name:string} | {kind:'line'; text:string; bare?:string}

function following(rows: SongRow[], i: number, skipped: string[]) {
  do i++
  while (skipped.includes(rows[i]?.kind))
  return rows[i]
}

const roman = ['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII']
const stanza = /^(\d{1,2}|[IVX]{1,4})(?:(?:(?<=\d)[.)]\s*|[.)]\s+)(?=[«"“„]?\p{L})|[.)]?$|(?<=\d)\s+(?=[«"“„]?\p{Lu}))/u
const verse = /^(?:(\d+|[IVX]+) )?(?:verse|куплет|строфа|запев|заспів|шумақ)(?: (\d+|[IVX]+))?$/iu

function verseNumber(value = '') {
  return Number(value) || roman.indexOf(value) + 1
}

export function headingNumber(name: string) {
  const hit = name.match(verse)
  return hit && verseNumber(hit[1] || hit[2])
}

// Номера в начале строф считаем заголовками только при последовательности от единицы.
function numbered(rows: SongRow[]): SongRow[] {
  const starts = new Map<number, {n:number; length:number}>()
  const named = new Set(rows.map(row => row.kind === 'heading' ? headingNumber(row.name) : null))
  const first = rows.findIndex(row => row.kind === 'line'), headed = rows.some(row => row.kind === 'heading')
  let n = 0, signs = true
  // Заголовок, под которым ещё не было слов.
  let open: string|undefined

  function prefix(i: number, text: string) {
    const above = rows[i-1], hit = text.match(stanza)
    if (!hit) return 0
    const number = verseNumber(hit[1]), sign = /[.)]/.test(hit[0]), alone = hit[0] === text
    // Внутри строфы новый куплет начинает только номер со знаком: «2. Слово». Список по строке на пункт остаётся списком.
    if (above?.kind === 'line' && above.bare === undefined && (!sign || alone || !headed && starts.has(i-1))) return 0
    // Под строкой «1. Название» снова «1.»: первый номер принадлежит песне, а не куплету.
    if (number === 1 && n === 1 && starts.has(first) && rows[first+1].kind !== 'line') {
      starts.clear()
      n = 0
    }
    // «Verse 1 / 2 Hands to hold»: под заголовком куплета число начинает его слова.
    if (number !== n+1 || named.has(number) || open && headingNumber(open) !== null) return 0
    // Номер страницы после последнего куплета остаётся без слов.
    if (alone && following(rows,i,['break','chords'])?.kind !== 'line') return 0
    if (!alone && !sign && (above?.kind === 'heading' || n && signs)) return 0
    if (number === 1) signs = sign
    return hit[0].length
  }

  for (const [i,row] of rows.entries()) {
    if (row.kind === 'heading') {
      open = row.name
      // Отдельную строку «1.» уже распознали в songRows.
      if (headingNumber(open) === n+1) n++
    } else if (row.kind === 'line') {
      const length = prefix(i,row.text)
      if (length) starts.set(i, {n:++n, length})
      open = length === row.text.length ? verseName(n) : undefined
    }
  }
  if (n < 2 || !starts.size) return rows
  return rows.flatMap((row,i) => {
    const start = starts.get(i)
    if (!start || row.kind !== 'line') return row
    const heading = {kind:'heading' as const, name:verseName(start.n)}
    const text = row.text.slice(start.length)
    return text ? [heading, {...row, text, bare:row.bare?.slice(start.length)}] : heading
  })
}

// «[Припев]» в конце куплета отсылает к припеву этой песни, как бы он ни назывался.
function linked(rows: SongRow[]): SongRow[] {
  const choruses = rows.map((row,i) => row.kind === 'heading' && refrain.test(row.name) &&
    following(rows,i,['break','chords'])?.kind === 'line' ? row.name : '')
  let chorus = choruses.find(Boolean)
  return rows.flatMap((row,i): SongRow[] => {
    chorus = choruses[i] || chorus
    if (row.kind !== 'line' || row.bare === undefined) return [row]
    // Внутри строфы пометка остаётся на виду: оператор сам решит, где повторить припев.
    if (following(rows,i,['chords'])?.kind === 'line') return [{kind:'line',text:row.text}]
    const line = {kind:'line' as const,text:row.bare}
    const next = following(rows,i,['break','chords'])
    const written = next?.kind === 'heading' && refrain.test(next.name)
    return chorus && !written ? [line,{kind:'heading',name:chorus}] : [line]
  })
}

const short = /^((?:\d{1,2}\s*)?(?:пр|куп))(?:[.:]+\s*[-–—]?|\s+[-–—])\s*(?=\p{L})(.+)$/iu

// «Пр. слова» начинает припев, если в тексте есть и другие пометки: «Пр:», припев без слов или номера строф.
function abbreviated(lines: string[]) {
  return lines.some(line => short.test(line)) && lines.some(line => {
    const part = section(line)
    return /^(?:\d{1,2}\s*(?:куп\.|[.)])|пр\.?:)/iu.test(line) || part && !part.lyric && refrain.test(part.name)
  })
}

export function songRows(input: string, agape = false) {
  const rows: SongRow[] = []
  const lines = input.split(lineBreak).map(line => line.trim().replace(/\\+$/u, '').trim())
  const brief = !agape && abbreviated(lines)
  let chart = false
  for (let text of lines) {
    // Одиночное тире оставляем для пропуска в переводе.
    if (!/[\p{L}\p{N}]/u.test(text) && !/^[-—]$/.test(text)) {
      rows.push({kind:'break'})
      continue
    }
    const chords = onlyChords(text,agape) && (agape || !letters.test(text))
    if (agape) {
      if (chords || /^[-–—| ]+[A-GH][\s|]*$/.test(text) || /^\(?повтор\s+[\d–-]+\s+раза?\)?$/iu.test(text))
        rows.push({kind:'chords'})
      else {
        const name = agapeHeading(text) && heading(text,true)
        rows.push(name ? {kind:'heading',name} : {kind:'line',text})
      }
      continue
    }
    if (repeatMark.test(text)) {
      rows.push({kind:'chords'})
      continue
    }
    const marked = brief && text.match(short)
    const part = chords ? undefined : section(text) ?? (marked && {name:heading(marked[1]+'.'), lyric:marked[2]})
    if (part) {
      rows.push({kind:'heading',name:part.name})
      if (!part.lyric) continue
      text = part.lyric
    }
    if (chords || part && onlyChords(text)) {
      chart = true
      rows.push({kind:'chords'})
      continue
    }
    // В песенниках ссылку на припев ставят и в конце строки куплета.
    const tail = text.match(/(?<!\s)\s*[[(](?:chorus|refrain|припев|рефрен|қайырма|приспів)[\])]\.?$/iu)
    rows.push(tail?.index ? {kind:'line',text,bare:text.slice(0,tail.index)} : {kind:'line',text})
  }
  if (chart) rows.forEach((row,i) => {
    if (row.kind === 'line' && letters.test(row.text)) rows[i] = {kind:'chords'}
  })
  return agape ? rows : linked(numbered(rows))
}
