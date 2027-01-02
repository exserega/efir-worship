import test from 'node:test'
import assert from 'node:assert/strict'

globalThis.window = {}
globalThis.location = {search:'?lang=en'}
const { prepareEntry } = await import('../frontend/src/presentation/catalog/search.ts')
const { songPaste, songRows } = await import('../frontend/src/presentation/editor/songHeading.ts')
const { automatic, parseSong, pieces, translated } = await import('../frontend/src/presentation/editor/songBreaks.ts')
delete globalThis.window
delete globalThis.location

const name = 'Pocket atlas'
const a = 'Amber tracks on copper maps\nFold the hills in two'
const b = 'Blue ink runs along the rails\nFills the clocks with rain'
const c = 'Crimson squares around the docks\nMark a sleepy crane'
const hook = 'Pin a button to the north\nTrace a paper moon'
const v1 = ['Verse 1',a], v2 = ['Verse 2',b], v3 = ['Verse 3',c]
const chorus = ['Chorus',hook], refrain = ['Refrain',hook]
const order = [v1,chorus,v2,chorus,v3,chorus]

function paste(label, input, typed, expected, initial = '', title = typed) {
  test(label, () => {
    const draft = songPaste(input,typed,initial)
    assert.equal(draft.title,title)
    const entry = prepareEntry({id:'',...draft})
    assert.deepEqual(entry.frames.map(f=>[f.section,f.text]),expected)
  })
}

for (const mark of ['Chorus','(Chorus)','Repeat Chorus','Refrain']) {
  const ref = mark === 'Refrain' ? refrain : chorus
  paste('без заголовков · '+mark, `${a}\n\n${ref[0]}:\n${hook}\n\n${b}\n\n${mark}\n\n${c}\n\n${mark}`,
    name,[v1,ref,v2,ref,v3,ref])
}

const ru = ['Рыжий поезд чертит круг','Синий поезд смотрит вдаль','Белый поезд ищет снег']
const refrainRu = ['Припев','Сложим карту вчетверо']
paste('Припев с точкой',`${ru[0]}\n\nПрипев:\n${refrainRu[1]}\n\n${ru[1]}\n\nПрипев.\n\n${ru[2]}\n\nПрипев.`,
  'Поезда',ru.flatMap((text,i)=>[[`Verse ${i+1}`,text],refrainRu]))

paste('сокращения из печатных сборников',`1. ${ru[0]}\n\nПр.: ${refrainRu[1]}\n\n2. ${ru[1]}\n\nПр.\n\nКуп. 3\n${ru[2]}\n\nПр. (2 р.)`,
  'Поезда',[['Verse 1',ru[0]],refrainRu,['Verse 2',ru[1]],refrainRu,['Куплет 3',ru[2]],refrainRu])
paste('«пр» внутри строки песни','Пр. Иоанн вышел\n\nКупол над рекой','Поезда',
  [['Verse 1','Пр. Иоанн вышел'],['Verse 1','Купол над рекой']])

for (const format of ['1. ','1) ','1 ','1\n','1.\n','1)\n','I. ','I) ','I\n','I.\n']) {
  const verse = (i,text) => format.replace('1',String(i)).replace('I','I'.repeat(i)) + text
  paste('номера · '+JSON.stringify(format),
    `${verse(1,a)}\n\nChorus:\n${hook}\n\n${verse(2,b)}\n\nChorus\n\n${verse(3,c)}\n\nChorus`,name,order)
}
paste('строчная после знака', '1. липовый лист\n\n2) кленовый ключ','Осень',
  [['Verse 1','липовый лист'],['Verse 2','кленовый ключ']])
paste('номера на отдельных строках и перед словами',`1.\n${a}\n\n2. ${b}\n\n3\n${c}`,name,[v1,v2,v3])
paste('первый куплет после припева',`Chorus\n${hook}\n\n${a}\n\nChorus\n\n${b}\n\nChorus`,
  name,[chorus,v1,chorus,v2,chorus])
paste('цифры перед строчными','1 day at a time\n\nChorus\nCopper roofs\n\n2 hands',name,
  [['Verse 1','1 day at a time'],['Chorus','Copper roofs'],['Verse 2','2 hands']])
paste('местоимение перед словом','I will sing\n\nII. copper ink',name,
  [['Verse 1','I will sing'],['Verse 1','II. copper ink']])
paste('римская цифра без знака перед заглавной','I Mark the trains\n\nII Mark the tracks',name,
  [['Verse 1','I Mark the trains'],['Verse 1','II Mark the tracks']])
paste('разрыв нумерации',`1. ${a}\n\n3. ${b}`,name,[['Verse 1','1. '+a],['Verse 1','3. '+b]])
paste('ссылка в конце строки',`1 ${a}\n\nRefrain:\n${hook}\n\n2 ${b}. [Refrain]\n\n3 ${c} [Refrain]`,name,
  [v1,refrain,['Verse 2',b+'.'],refrain,v3,refrain])
paste('следующий номер после наибольшего',`Verse 6\n${a}\n\nChorus\n${hook}\n\n2 Verse\n${b}\n\nChorus\n\n${c}`,
  name,[['Verse 6',a],chorus,['2 Verse',b],chorus,['Verse 7',c]])
paste('первый припев с отступом',`Verse 1\n${a}\nChorus\n\n${hook}\nChorus\n${hook}\nChorus\n\n${c}`,
  name,[v1,chorus,chorus,['Chorus',c]])
paste('отступ после каждого припева',`${a}\n\nChorus\n\n${hook}\n\n${b}\n\nChorus\n\n${c}\n\nChorus`,name,order)
paste('Verse без номера',`Verse\n\n${a}\n\nChorus\n\n${hook}\n\nVerse\n\n${b}\n\nChorus\n\n${hook}`,name,
  [['Verse',a],chorus,['Verse',b],chorus])
paste('последний припев изменён',`Verse 1\n\n${a}\n\nChorus\n\n${hook}\n\nVerse 2\n\n${b}\n\nChorus\n\n${c}`,
  name,[v1,chorus,v2,['Chorus',c]])
paste('пустая строка внутри припева',`Verse 1\n${a}\n\nChorus\n${hook}\n\n${c}\n\nVerse 2\n${b}\n\nChorus`,
  name,[v1,chorus,['Chorus',c],v2,chorus,['Chorus',c]])
paste('припев каждый раз целиком', [a,b,c].map(v=>v+'\n\nChorus:\n'+hook).join('\n\n'),name,order)
paste('все заголовки с отступами',`Verse 1\n\n${a}\n\nChorus\n\n${hook}\n\nVerse 2\n\n${b}\n\nChorus\n\nVerse 3\n\n${c}\n\nChorus`,
  name,order)
paste('нет заголовков',`${a}\n\n${b}\n\n${c}`,name,[v1,['Verse 1',b],['Verse 1',c]])
paste('две строфы до припева',`${a}\n\n${b}\n\nChorus\n${hook}`,name,[v1,['Verse 1',b],chorus])

test('перевод с номерами и ссылкой на припев', () => {
  const {lines,pairs} = parseSong('1. Rusty rails\n\nRefrain:\nPaper map\n\n2. Tiny roofs [Refrain]\n\n3. Snowy track','Verse 1')
  const second = translated('1\nРжавые рельсы\n\nПрипев:\nБумажная карта\n\n2\nКрыши малы [Припев]\n\n3\nЗаснеженный путь')
  assert.equal(second.length,pairs)
  assert.deepEqual(pieces(lines,automatic(lines,2),second).map(f=>[f.text,f.translation]),[
    ['Rusty rails','Ржавые рельсы'],['Paper map','Бумажная карта'],['Tiny roofs','Крыши малы'],
    ['Paper map','Бумажная карта'],['Snowy track','Заснеженный путь'],
  ])
  assert.deepEqual(translated('I. Путь\n\nII. след'),['Путь','след'])
})

for (const mark of ['(2X)','x2','2x','(x2)','Repeat','(REPEAT)','(2 times)','twice','2 раза','х2','Повторить 2 раза','дважды']) {
  paste('строка повтора · '+mark,`Verse 1\n${a}\n${mark}\nChorus\n${hook}\n${mark}\nVerse 2\n${b}\nChorus\n${mark}\nChorus`,
    name,[v1,chorus,v2,chorus,chorus])
}
const inline = 'Tin bells (x2)\nСиний поезд дважды х2'
paste('пометки в словах',`Chorus x2\n${inline}`,name,[['Chorus',inline]])

paste('аккорды до и после слов',`Intro: G D Em C\n\nVerse 1\nG\n${a}\nD\n\nInstrumental\nG D Em C (x2)\nChorus\nN.C.\n${hook}\nN.C. G D\nG - D - Em - C`,
  name,[v1,chorus])
paste('одиночные аккорды при вступлении',`Verse 1\nA\n${a}\nH\nIntro: G D Em C`,name,[v1])
paste('аккорды в скобках',`[Intro]\n[G D Em C]\n\n[Verse 1]\n[Am]\n${a}`,name,[v1])
paste('проигрыш',`Вступление: Am F C G\nКуплет 1\nAm F\n${ru[0]}\nПроигрыш: Am F C G\nПрипев\nC\n${refrainRu[1]}`,
  'Поезда',[['Куплет 1',ru[0]],refrainRu])
for (const section of ['Turnaround','Vamp','Tag','Ending','Связка','Переход','Кода','Окончание']) {
  paste('только аккорды · '+section,`Verse 1\n${a}\n\n${section}\nG D/F# Em7 Cadd9\n\nChorus\n${hook}`,name,[v1,chorus])
}
paste('буква без аккордов', 'Verse 1\nA\nAm I a pencilled dot',name,[['Verse 1','A\nAm I a pencilled dot']])
paste('буква после пометки', 'Verse 1\nA\n(x2)\nAtlas in my sleeve',name,[['Verse 1','A\nAtlas in my sleeve']])

const title = 'Atlas’s Pocket'
const titled = `${title}\n\nVerse 1\n${a}`
paste('пустое название',titled,'',[v1],'',title)
paste('название из поиска',titled,'atlas',[v1],'atlas',title)
paste('введено то же название',titled,title,[v1])
paste('другие кавычки и регистр',titled,"  atlas'S pocket  ",[v1],'',title)
paste('введено другое название',titled,name,[['Verse 1',title],v1],'atlas')
paste('название перед нумерованными строфами',`${name}\n\n1. ${a}\n\n2. ${b}`,'atlas',[v1,v2],'atlas',name)
paste('первый куплет не становится названием','1. Paper roof\n\nChorus\nCopper dial\n\n2. Paper mill','atlas',
  [['Verse 1','Paper roof'],['Chorus','Copper dial'],['Verse 2','Paper mill']],'atlas')

test('Agape сохраняет прежний разбор', () => {
  const text = '1. Copper\n\nChorus\nPaper moon\n\n2. Rails\n(2X)\nN.C.\nG D Em C (x2)'
  const {lines} = parseSong(text,'Verse 1',true)
  assert.deepEqual(lines.map(l=>[l.section,l.text]),[
    ['Verse 1','1. Copper'],['Chorus','Paper moon'],['Chorus','2. Rails'],
    ['Chorus','(2X)'],['Chorus','N.C.'],['Chorus','G D Em C (x2)'],
  ])
  assert.deepEqual(songRows('1.',true),[{kind:'line',text:'1.'}])
})
