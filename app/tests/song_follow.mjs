import test from 'node:test'
import assert from 'node:assert/strict'
import { pageSongIndex } from '../frontend/src/presentation/pageSongIndex.ts'
import { followTarget, newWords } from '../frontend/src/presentation/songFollow.ts'
import { namedVerse, shortPassage } from '../frontend/src/scripture/namedVerse.ts'

const slide = (id, text, options = {}) => ({ kind:'song', id, text, section:'Куплет', song_id:'one', ...options })
const chorus = 'Ты достоин хвалы\nВеликий наш Господь'
const song = [
  slide('verse', 'Дивный свет сияет нам\nВ тишине ночной'),
  slide('chorus', chorus),
  slide('again', chorus),
  slide('second', 'Каждый день с Тобой идём\nПо пути любви'),
  slide('last', 'Слава Тебе вовек аминь'),
]

// Как в пульте: расшифровка накапливается, каждое показанное место запоминается.
function sing(slides, shown, phrases, memory = { heard:'', time:0 }, start = 1000) {
  const search = pageSongIndex(slides, 'page', 'Песня')
  const path = []
  let time = start
  for (const heard of phrases) {
    time += 400
    const data = search(heard, shown)
    if (!data) continue
    const target = followTarget(slides, shown, { data, local:true, held:false, approximate:data.approximate, heard, time }, memory)
    if (!target) continue
    memory = { heard, time }
    shown = target
    path.push(target)
  }
  return path
}
function growing(text) {
  const words = text.replaceAll('\n', ' ').split(' ')
  return words.map((_, i) => words.slice(0, i + 1).join(' '))
}

test('Последние слова слайда открывают следующий, песня проходит до конца', () => {
  const text = song.map(item => item.text).join(' ')
  assert.deepEqual(sing(song, 'verse', growing(text)), ['chorus', 'again', 'second', 'last'])
})

test('Повторённая расшифровка тех же слов слайд второй раз не меняет', () => {
  const line = chorus.replace('\n', ' ')
  assert.deepEqual(sing(song, 'chorus', [line, line, line + ' ']), ['again'])
})

test('Пропущенный конец слайда догоняют слова следующего', () => {
  assert.deepEqual(sing(song, 'verse', ['Дивный свет сияет', 'Дивный свет сияет Ты достоин хвалы']), ['chorus'])
})

test('Дальний слайд, короткая и неточная фраза показ не меняют', () => {
  assert.deepEqual(sing(song, 'verse', ['Каждый день с Тобой идём']), [])
  assert.deepEqual(sing(song, 'verse', ['Ты достоин']), [])
  assert.deepEqual(sing(song, 'again', ['Кождый день с Табой']), [])
})

test('Другая песня, выключенный слайд и край плана', () => {
  const other = [song[0], slide('foreign', chorus, { song_id:'two' })]
  assert.deepEqual(sing(other, 'verse', ['Дивный свет сияет нам В тишине ночной', 'Дивный свет сияет нам В тишине ночной Ты достоин хвалы']), [])
  const hidden = [song[0], slide('off', 'Скрытые слова песни здесь', { disabled:true }), song[3]]
  assert.deepEqual(sing(hidden, 'verse', growing(song[0].text)), ['second'])
  assert.deepEqual(sing(song, 'last', growing(song[4].text)), [])
})

test('Повтор слайда возвращает его, окончание только что спетого — нет', () => {
  const pair = [song[0], song[3]]
  const line = song[0].text.replace('\n', ' ')
  assert.deepEqual(sing(pair, 'verse', [line, line, line]), ['second'])
  const memory = { heard:line, time:1000 }
  assert.deepEqual(sing(pair, 'second', [line + ' Дивный свет сияет'], memory, 1500), [])
  assert.deepEqual(sing(pair, 'second', [line + ' Дивный свет сияет'], memory, 5000), ['verse'])
})

test('Новые слова считаются и при уточнённой или обрезанной расшифровке', () => {
  assert.equal(newWords('раз два три четыре пять', 'раз два три'), 2)
  assert.equal(newWords('два три четыре', 'раз два три'), 1)
  assert.equal(newWords('раз два тры четыре пять', 'раз два три четыре'), 1)
  assert.equal(newWords('совсем другие слова', 'раз два три'), undefined)
})

const verse = (translation, text = 'Текст') => ({ reference:'Иоанна 3:16', translation, text })
const match = (options = {}) => ({ reference:'Иоанна 3:16', evidence:'exact', intent:'mention',
  verses:[verse('Синодальный'), verse('НРП')], ...options })

test('Без подтверждения показывается только ясно названный адрес', () => {
  assert.equal(namedVerse([match()], 'НРП').translation, 'НРП')
  assert.equal(namedVerse([match()], '').translation, 'Синодальный')
  assert.equal(namedVerse([match()], 'Кассиан'), undefined)
  assert.equal(namedVerse([match(), match({ reference:'Римлянам 8:28' })], ''), undefined)
  assert.equal(namedVerse([match({ verses:[] })], ''), undefined)
  for (const evidence of ['context', 'single', 'quote', 'similar_quote', 'semantic'])
    assert.equal(namedVerse([match({ evidence })], ''), undefined)
  for (const intent of ['correct', 'next', 'previous', 'translation', 'relative', 'quote'])
    assert.equal(namedVerse([match({ intent })], ''), undefined)
  assert.equal(shortPassage(verse('НРП', 'а\nб\nв')), true)
  assert.equal(shortPassage(verse('НРП', 'а\nб\nв\nг')), false)
})

test('English full forms, long vowels and a repeated chorus follow the order of slides', () => {
  const slides = [slide('one', "We're closing the gate"), slide('two', 'Wait near the green door'),
    slide('three', 'Wait near the green door'), slide('four', 'The station is quiet')]
  const text = 'we are closing the gaaate wait near the greeeen door wait near the green door'
  assert.deepEqual(sing(slides, 'one', growing(text)), ['two','three','four'])
  assert.equal(newWords("we’re closing the gate", 'we are closing the gate'), 0)
  assert.equal(newWords("we are closing the gate", "we're closing the gate"), 0)
})

test('Short contractions, unclear vowels, overlapping endings and similar sounds cannot advance', () => {
  const next = slide('next', 'The station is quiet')
  for (const [line, heard] of [["We are home", "we're home"], ['The glistening clouds', 'the glistening clou'],
    ['Glo glo glowing lights', 'glow glow glowing lights']])
    assert.deepEqual(sing([slide('a',line), next], 'a', [heard]), [])
  const slides = [slide('a','Wait at the gate'),next,slide('b','Stand at the gate')]
  assert.deepEqual(sing(slides, 'a', ['at the gate']), [])
  assert.deepEqual(sing(slides, 'a', ['wait at the gate']), ['next'])
  assert.deepEqual(sing([slide('x','see the son'), next, slide('y','see the soon')], 'x', ['see the soooon']), [])
})

test('Split words from streaming recognition count once and do not skip the repeated chorus', () => {
  const slides = [slide('start', 'See you tomorrow'), slide('repeat', 'See you tomorrow'), slide('end', 'End')]
  assert.equal(newWords('see you to morrow', 'see you tomorrow'), 0)
  assert.deepEqual(sing(slides, 'start', growing('see you to morrow see you to morrow')), ['repeat','end'])
  assert.deepEqual(sing(slides, 'start', ['see you to morrow', 'see you tomorrow']), ['repeat'])
  assert.deepEqual(sing([slide('one','Back tomorrow'), slides[2]], 'one', ['back to morrow']), [])
})

test('A split compound needs three neighbouring words on the same visible slide', () => {
  const song = [slide('a', 'Watch the lighthouse near the shore'), slide('b', 'Follow the path')]
  assert.deepEqual(sing(song, 'a', ['watch the light house near the shore']), ['b'])
  const end = [slide('a', 'Walking towards the lighthouse'), song[1]]
  assert.deepEqual(sing(end, 'a', ['walking towards the light house']), ['b'])
  assert.deepEqual(sing(end, 'a', ['towards the light house']), [])
  const literal = slide('literal', 'They built a light house', {song_id:'different'})
  assert.deepEqual(sing([...end, literal], 'a', ['walking towards the light house']), [])
  const split = [slide('a', 'Walking towards'), slide('middle', 'the lighthouse'), song[1]]
  assert.deepEqual(sing(split, 'middle', ['walking towards the light house']), [])
})

test('An uncertain last word waits for the next English line, without skipping it', () => {
  const song = [slide('one', 'We walk beside the river'), slide('two','The early bells are ringing'), slide('three','Home')]
  const partial = 'we walk beside the driver'
  assert.deepEqual(sing(song, 'one', [partial]), [])
  assert.deepEqual(sing(song, 'one', [partial, partial + ' the early bells']), ['two'])
  const targets = pageSongIndex(song, 'page', 'Song')('we walk beside the river')
  const incomplete = { ...targets, tied:2 }
  const suggestion = {data:incomplete, time:5000, local:true, heard:'we walk beside the river'}
  assert.equal(followTarget(song, 'one', suggestion, {time:0, heard:''}), undefined)
})
