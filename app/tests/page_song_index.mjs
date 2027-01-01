import test from 'node:test'
import assert from 'node:assert/strict'
import { hold, recommend } from '../frontend/src/presentation/songRecommendation.ts'
import { pageSongIndex, songPageKey } from '../frontend/src/presentation/pageSongIndex.ts'

function lyric(id, text, options = {}) {
  return { kind:'song', id, text, section:'Куплет', ...options }
}

function choice(phrase, ids, options = {}) {
  const hits = ids.map(slide_id => ({ slide_id, presentation_id:'one', exact_words:phrase.split(' ').length }))
  return { version:'desk', heard:phrase, held:false, data:{hits,tied:hits.length}, song:hits[0], ...options }
}

test('Пауза не меняет кнопки, более точная строка меняет место', () => {
  const shared = choice('Слава тебе', ['a','b'])
  const paused = hold(shared)
  assert.equal(paused.held, true)
  assert.equal(hold(paused), paused)
  assert.equal(paused.data, shared.data)
  const reordered = choice('Слава тебе', ['b','a'])
  assert.deepEqual(recommend(paused, reordered).data.hits.map(hit=>hit.slide_id), ['a','b'])
  const specific = choice('Слава тебе Бог Отец', ['a'])
  assert.equal(recommend(paused, specific), specific)
  assert.equal(recommend(specific, shared).data, specific.data)
  assert.equal(recommend(specific, choice('Славо тебе', ['a'], { approximate:true })).data, specific.data)
  const other = choice('С небесами', ['c'])
  assert.equal(recommend(hold(specific), other), other)
  assert.equal(recommend(specific, { ...shared, version:'changed' }).data, shared.data)
})

test('Смена активного кадра не влияет на ключ текста, правка и отключение влияют', () => {
  const line = lyric('a', 'Дивный свет')
  assert.deepEqual(songPageKey([line]), songPageKey([{...line, actions:{}}]))
  for (const edit of [{text:'Новый день'},{disabled:true},{song_id:'new'}])
    assert.notDeepEqual(songPageKey([line]), songPageKey([{...line, ...edit}]))
})

function index(...slides) {
  return pageSongIndex(slides, 'page', 'Песни')
}

test('Подсказка с двух слов, включая границу слайда', () => {
  const match = index(lyric('a', 'Снова плывут облака'), lyric('b', 'Снова приходит утро'))
  assert.equal(match('плывут'), undefined)
  assert.equal(match('снова', 'b'), undefined)
  assert.equal(match('посторонние слова снова плывут').tied, 1)
  assert.equal(match('снова приходит утро').hits[0].word_count, 3)
  assert.equal(match('снова утро'), undefined)
  assert.equal(match('облака снова').hits[0].number, 2)
})

test('Отдельное слово отмечает только целый однословный слайд, включая перевод', () => {
  const style = {composition:{primary:{},additional:[{text:'Amen!'}]}}
  const match = index(lyric('verse', 'Я пою аминь', {style}), lyric('solo', 'АМИНЬ!', {style}),
    lyric('again', 'Аминь, аминь'), lyric('disabled', 'Аминь', {disabled:true}))
  for (const word of ['аминь', 'Amen', 'Аминь!']) {
    const result = match(word)
    assert.deepEqual(result.hits.map(hit => hit.slide_id), ['solo'])
    assert.equal(result.hits[0].exact_words, 1)
    assert.equal(result.hits[0].word_count, 1)
  }
  assert.equal(match('амин'), undefined)
  assert.equal(match('пою аминь').hits[0].slide_id, 'verse')
  assert.equal(match('аминь').hits[0].next_slide.slide_id, 'again')
  const repeat = index(lyric('a', 'Свят'), lyric('b', 'Свят!'))
  assert.equal(repeat('свят').tied, 2)
  assert.equal(repeat('свят свят').hits[0].slide_id, 'b')
})

test('Несколько песен на странице, пропуски и запрещённые переходы', () => {
  const one = lyric('a', 'весенний ветер', {song_id:'one'})
  const two = lyric('b', 'новый день', {song_id:'two'})
  const match = index(one, two)
  assert.equal(match('ветер новый день').hits[0].exact_words, 2)
  assert.equal(match('весенний ветер').hits[0].next_slide, undefined)
  const cut = index(one, lyric('x', 'тихая ночь', {disabled:true}), {...two, song_id:'one'})
  assert.equal(cut('тихая ночь'), undefined)
  assert.equal(cut('весенний ветер').hits[0].next_slide, undefined)
  assert.equal(cut('ветер новый'), undefined)
  assert.equal(index({...one, kind:'text'})('весенний ветер'), undefined)
})

test('Дорожки не смешиваются, невидимые блоки и поля не участвуют', () => {
  const layout = { primary:{hidden:true}, additional:[
    {text:'яркий луч'}, {text:'голубые дали',opacity:0}, {text:'небо над нами',field:'title'},
  ] }
  const match = index(lyric('a','скрытая строка',{style:{composition:layout}}),
    lyric('b','луч солнца',{style:{composition:{primary:{},additional:[{text:'морской прибой'}]}}}))
  for (const text of ['скрытая строка','голубые дали','небо над нами']) assert.equal(match(text), undefined)
  assert.equal(match('яркий луч').hits[0].additional,true)
  assert.equal(match('луч морской').hits[0].word_count,2)
  assert.equal(match('яркий луч').hits[0].next_slide.excerpt,'морской прибой')
  assert.equal(match('луч морской прибой').hits[0].slide_id,'b')
  assert.equal(match('прибой солнца'),undefined)
})

test('Повтор на одном слайде не дублирует метки, частые слова не заливают сетку', () => {
  const match = index(lyric('a', 'И тёплый вeтер, ветер'), lyric('b', 'летит вдаль'))
  assert.equal(match('и'), undefined)
  assert.equal(index(lyric('a','и ты'))('и ты').hits[0].exact_words,2)
  assert.equal(match('ВЕТЕР'), undefined)
  assert.equal(match('ветер ветер').tied, 1)
  assert.equal(match('теплый ветер').hits[0].exact_words, 2)
  const common = index(...Array.from({length:10}, (_,i) => lyric(String(i),'Снова свет')))
  assert.equal(common('снова'), undefined)
  assert.equal(common('снова свет').tied, 10)
  assert.equal(common('снова свет','7').hits[0].slide_id, '7')
})

test('Одно отличие на пару, только в длинном слове и при однозначном результате', () => {
  const match = index(lyric('a', 'Слава Тебе Боже'), lyric('b', 'Песня на устах'))
  for (const query of ['славо тебе', 'слава тебя', 'слаа тебе', 'слава тебее']) {
    const result = match(query)
    assert.equal(result.hits[0].slide_id, 'a')
    assert.equal(result.hits[0].word_count, 2)
    assert.equal(result.hits[0].exact_words, 1)
  }
  for (const query of ['славо тебя', 'слава где', 'песня но', 'тебе слава', 'слово тебе'])
    assert.equal(match(query), undefined)
  const variants = index(lyric('a', 'Слава Тебе'), lyric('b', 'Слава Тебя'))
  assert.equal(variants('слава теби'), undefined)
  assert.deepEqual(variants('слава тебе').hits.map(hit => hit.slide_id), ['a'])
})

test('Пение: потерянный предлог, слитное произношение, окончание и протяжные гласные', () => {
  const match = index(lyric('bridge', 'Слава в вышних,\nБог всего!'), lyric('verse', 'Слава тебе Бог'))
  for (const text of ['слава вышних', 'слава вышний', 'слава вышли', 'слава в вышли',
    'славааааа ввышниииии', 'СЛАВА в ВЫШНИ', 'слава ввышних', 'слава в вышних']) {
    assert.equal(match(text)?.hits[0].slide_id, 'bridge', text)
  }
  for (const text of ['слава', 'вышних', 'вышли', 'слава вышка', 'слава дому', 'снова вышли'])
    assert.equal(match(text), undefined, text)
  const exact = index(lyric('one', 'Слава в вышних'), lyric('two','Слава вышли'))
  assert.equal(exact('слава вышли').hits[0].slide_id,'two')
})

test('Пение: проглоченное короткое слово требует контекста, повторы не угадываем', () => {
  const match = index(lyric('a','Ты достоин Бог всего'), lyric('b','Слава в вышних,\nБог всего!'),
    lyric('c','Ты Бог всего'))
  assert.equal(match('всего'), undefined)
  assert.equal(match('бо всего'), undefined)
  assert.equal(match('всего', undefined, 'b')?.hits[0].slide_id, 'b')
  assert.equal(match('бо всего', undefined, 'b')?.hits[0].slide_id, 'b')
  assert.equal(match('слава вышли всего')?.hits[0].slide_id,'b')
  assert.equal(match('слава вышли бог всего')?.hits[0].slide_id,'b')
  assert.equal(match('бог всего').tied, 3)
  assert.equal(match('бог всего', undefined, 'b')?.hits[0].slide_id,'b')
  assert.equal(match('ты бог всего', undefined, 'b').hits[0].slide_id,'c')
  assert.equal(match('слава', undefined, 'b'), undefined)
  assert.equal(index(lyric('a','Бог всего'))('бо всего')?.hits[0].slide_id,'a')
})

test('Общие правила работают на новой песне без словаря фраз', () => {
  const match = index(lyric('a','Цветы на рассвете'), lyric('b','Свет и радость'),
    lyric('c','Голос над рекой'), lyric('d','Снова у окна мой рассвет'))
  for (const [text,id] of [['цветы рассвете','a'], ['цветы нарассвете','a'],
    ['цветыыы на рассвеееете','a'], ['свет ирадост','b'], ['свет радость','b'],
    ['голос на рекой','c'], ['снова окна рассвет','d']]) {
    assert.equal(match(text)?.hits[0].slide_id,id,text)
  }
  for (const text of ['окна', 'рассвет', 'вновь', 'свет дождь', 'красота радость',
    'свет цветы', 'свет на рассвете вдали', 'окна цветы', 'голос рекой'])
    assert.equal(match(text),undefined,text)
})

test('Когда пропуск даёт строку другого слайда, точная пара остаётся первой', () => {
  const match = index(lyric('a','Вновь к тебе'), lyric('b','Вновь тебе'), lyric('c','Жду ответа'))
  const result = match('вновь тебе','a')
  assert.equal(result.reason,'ambiguous')
  assert.deepEqual(result.hits.map(hit=>hit.slide_id),['b','a'])
  assert.equal(match('вновь к тебе').hits[0].slide_id,'a')
  assert.equal(match('вновь к тебе').tied,1)
  assert.equal(match('жду ответа',undefined,'a').hits[0].slide_id,'c')
})

test('Нельзя восполнить пропуск через границу песни, перевода или отключённый слайд', () => {
  const first = lyric('a','Корабль в',{song_id:'one'})
  const last = lyric('b','Море открытом',{song_id:'two'})
  assert.equal(index(first,last)('корабль море'),undefined)
  assert.equal(index(lyric('a','Корабль в море',{disabled:true}))('корабль море'),undefined)
  const composition = {primary:{},additional:[{text:'Море открытом'}]}
  assert.equal(index(lyric('a','Корабль в',{style:{composition}}))('корабль море'),undefined)
})

test('Более длинная фраза уточняет повтор даже с потерянным окончанием', () => {
  const match = index(lyric('a','Громко поют о любви'), lyric('b','Тихо поют о любви'))
  assert.equal(match('поют любв'),undefined)
  assert.equal(match('тихо поют любв',undefined,'a').hits[0].slide_id,'b')
  assert.equal(match('громко поют любви').hits[0].slide_id,'a')
  assert.equal(index(lyric('a','Ведь ты забрал весь'))('весь забрал'),undefined)
})

test('Растяжение гласных сохраняет исходные двойные буквы', () => {
  const match = index(lyric('a','Я смеюсь'), lyric('b','Мы прекраснее звёзд'), lyric('c','Мы видим море'))
  assert.equal(match('мы прекраснеееее').hits[0].slide_id,'b')
  assert.equal(match('мы прекраснеееее').approximate,false)
  assert.equal(match('мы прекраснее').hits[0].slide_id,'b')
  assert.equal(match('мыыы виииидим').hits[0].slide_id,'c')
})

test('Распев с повтором короткого начала уточняется продолжением', () => {
  const match = index(lyric('7','Аллилуйя Вся хвала тебе мой царь'),
    lyric('18','Але але алелуя Вся хвала тебе мой царь'), lyric('19','Але але алелуя Вся хвала тебе всегда'),
    lyric('26','Але але алелуя Вся хвала тебе мой царь'))
  const ids = text => match(text)?.hits.map(hit => hit.slide_id)
  assert.deepEqual(ids('алле алле аллилуйя'),['18','19','26'])
  assert.deepEqual(ids('але але аллилуйя вся хвала тебе мой царь'),['18','26'])
  const result = match('алле алле аллилуйя вся хвала тебе мой царь')
  assert.equal(result.hits[0].exact_words,5)
  assert.equal(result.approximate,true)
  assert.deepEqual(ids('аллилуйя вся хвала тебе мой царь'),['7'])
  assert.deepEqual(ids('вся хвала тебе мой царь'),['7','18','26'])
  assert.equal(match('алле'),undefined)
  assert.equal(match('алле алле апельсин'),undefined)
  const other = index(lyric('a','Ла ла лалала'),lyric('b','Ла ла радуга'))
  assert.equal(other('лааa ла лаллала')?.hits[0].slide_id,'a')
  const variants = index(lyric('a','Ла ла лалала'),lyric('b','Ла ла лаллала'))
  assert.equal(variants('ла ла лаллала').hits[0].slide_id,'b')
})

test('Более длинное продолжение и две версии другой песни заменяют прежнюю подсказку', () => {
  const first = choice('але але',['1','2','3'])
  const refined = choice('вся хвала тебе мой царь',['1','3'],{approximate:true,reason:'singing'})
  assert.equal(recommend(first,refined),refined)
  const other = choice('вся хвала тебе мой царь',['4','5'],{song:undefined})
  other.data.hits.forEach(hit => { hit.presentation_id = hit.slide_id })
  assert.equal(recommend(first,other),other)
  other.data.hits[0].exact_words = 3
  assert.equal(recommend(first,other).data,first.data)
})

test('English full forms, curly apostrophes and punctuation-free recognition preserve the slide', () => {
  const original = 'We’re waiting here until you’ve finished'
  const match = index(lyric('entry', original), lyric('next', "I will walk back later"))
  for (const text of ["WE'RE waiting here until you've finished", 'we are waiting here until you have finished',
    'we are waiting here until youve finished']) {
    const result = match(text)
    assert.equal(result.hits[0].excerpt, original)
    assert.equal(result.hits[0].remaining, 0)
    assert.equal(result.hits[0].exact_words, 8)
    assert.equal(result.approximate, false)
  }
  assert.equal(match("I’ll walk back later").hits[0].slide_id, 'next')
  for (const [text, heard] of [["we're here", 'were here'], ["we'll meet", 'well meet'],
    ["I'll follow", 'ill follow'], ["she'll wait", 'shell wait'], ["Peter's", 'Peter is']])
    assert.notEqual(index(lyric('x', text))(heard)?.approximate, false)
})

test('English sustained vowels respect double letters and the actual vocabulary', () => {
  const match = index(lyric('one', 'check the green door'), lyric('two', 'more freedom today'))
  for (const [heard, id] of [['check the greeeeen doooor', 'one'], ['more freeeedoooom todaaay', 'two']]) {
    const data = match(heard)
    assert.equal(data.hits[0].slide_id, id)
    assert.equal(data.approximate, false)
  }
  const both = index(lyric('son', 'see the son'), lyric('soon', 'see the soon'))
  assert.equal(both('see the soon').hits[0].slide_id, 'soon')
  assert.equal(both('see the son').hits[0].slide_id, 'son')
  assert.notEqual(both('see the soooon')?.approximate, false)
})

test('Sung prefixes, clipped consonants and lost endings remain hints', () => {
  const match = index(lyric('start', 'glo glo glowing lights'), lyric('end', 'watch the red morning clouds'))
  const result = match('glow glow glowing lights')
  assert.equal(result.hits[0].slide_id, 'start')
  assert.equal(result.hits[0].exact_words, 2)
  assert.equal(result.approximate, true)
  for (const heard of ['morning clou', 'red mornin', 're morning']) {
    assert.equal(match(heard)?.hits[0].slide_id, 'end', heard)
    assert.equal(match(heard)?.approximate, true)
  }
  const ambiguous = index(lyric('a', 'glo glo glowing'), lyric('b', 'glow glow glowing'))
  assert.equal(ambiguous('glow glow glowing').hits[0].slide_id, 'b')
  assert.equal(ambiguous('glo glo glowing').hits[0].slide_id, 'a')
})

test('English normalization stays within the visible language track', () => {
  const style = {composition:{primary:{},additional:[{text:"We're near the school"},{text:"We’re far away",hidden:true}]}}
  const match = index(lyric('a', 'Вечерний свет', {style}))
  assert.equal(match('we are near the schooool').hits[0].additional, true)
  assert.equal(match('свет we'), undefined)
  assert.equal(match('far away'), undefined)
})
