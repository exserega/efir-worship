// Синтетические искажения текста измеряют поиск, не качество распознавания звука.
import { readFileSync } from 'node:fs'
import { normalizer, pageSongIndex } from '../frontend/src/presentation/pageSongIndex.ts'

const counts = new Map()
function check(match, id, kind, text, context) {
  const row = counts.get(kind) ?? { всего:0, найдено:0, верно:0, ошибка:0, увереннаяОшибка:0 }
  row.всего++
  const result = match(text, undefined, context)
  if (result?.hits.some(hit => hit.slide_id === id)) row.найдено++
  if (result?.tied === 1) {
    if (result.hits[0].slide_id === id) row.верно++
    else {
      row.ошибка++
      if (!result.approximate && result.hits[0].word_count === result.hits[0].exact_words) row.увереннаяОшибка++
    }
  }
  counts.set(kind, row)
}

let pages = 0, slides = 0
let foreign = 0, suggested = 0
const times = []
for (const page of JSON.parse(readFileSync(0, 'utf8'))) {
  const match = pageSongIndex(page, 'page', '')
  const songs = page.filter(s => s.kind === 'song' && !s.disabled && s.text &&
    !s.style?.composition?.primary.hidden && s.style?.composition?.primary.opacity !== 0)
  if (songs.length) pages++
  // Контроль с переставленными словами. Исключаем настоящие пары,
  // в том числе на границах слайдов, и сочетания с короткой связкой.
  const pageWords = songs.flatMap(s => s.text.match(/\p{L}+/gu)?.map(normalizer(s.text)) ?? [])
  const pairs = new Set()
  for (let i = 1; i < pageWords.length; i++) {
    pairs.add(pageWords[i-1]+' '+pageWords[i])
    if (i >= 2 && pageWords[i-1].length <= 2) pairs.add(pageWords[i-2]+' '+pageWords[i])
  }
  for (const { id, text } of songs) {
    slides++
    const tokens = text.match(/\p{L}+/gu)?.map(normalizer(text)) ?? []
    for (let i = 1; i < tokens.length; i++) {
      const [a,b] = tokens.slice(i-1,i+1)
      const pair = a+' '+b
      const reversed = b+' '+a
      if (Math.min(a.length,b.length) >= 4 && !pairs.has(reversed)) {
        foreign++
        if (match(reversed)) suggested++
      }
      const start = performance.now()
      check(match,id,'точная пара',pair)
      if (b.length >= 4 && /[аеёиоуыэюя]/u.test(b)) {
        check(match,id,'тянется гласная',a+' '+b.replace(/[аеёиоуыэюя]/u, '$&$&$&$&'))
        check(match,id,'потеря конца',a+' '+b.slice(0,-1))
      }
      if (a.length === 3 && b.length >= 4)
        check(match,id,'неполное начало',a.slice(0,-1)+' '+b)
      if (i >= 2 && a.length <= 2 && tokens[i-2].length >= 3 && b.length >= 3) {
        const left = tokens[i-2]
        check(match,id,'пропуск короткого',left+' '+b)
        check(match,id,'слияние',left+' '+a+b)
        if (b.length >= 5) check(match,id,'пропуск и обрыв',left+' '+b.slice(0,-1))
      }
      if (i >= 3 && a.length <= 3 && b.length >= 4) {
        const prefix = tokens.slice(0,i-1).join(' ')
        const heard = match(prefix)
        const context = heard?.tied === 1 ? heard.hits[0].slide_id : undefined
        check(match,id,'хвост по контексту',b,context)
      }
      times.push(performance.now()-start)
    }
  }
}
console.log('Страниц с песнями',pages,'слайдов с текстом',slides)
for (const [kind, row] of counts) console.log(kind, JSON.stringify(row))
console.log('Обратный порядок',foreign,'подсказок',suggested)
console.log('P95 группы запросов, мс',times.sort((a,b)=>a-b)[Math.floor(times.length*.95)]?.toFixed(3))
