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

// Пометка припева в конце куплета
const again = [v1,refrain,v2,refrain,v3,refrain]
paste('ссылка уже в первом куплете, слова сразу под ним',
  `1 ${a} [Refrain]\n\nRefrain:\n${hook}\n\n2 ${b} [Refrain]\n\n3 ${c} [Refrain]`,name,again)
paste('слова припева в конце листа',
  `1. ${a} [Refrain]\n\n2. ${b} [Refrain]\n\n3. ${c} [Refrain]\n\nRefrain:\n${hook}`,name,again)
paste('припев назван иначе, чем в пометке',`1 ${a}\n\nChorus:\n${hook}\n\n2 ${b} [Refrain]`,name,[v1,chorus,v2,chorus])
paste('пометка без слов припева',`1 ${a} (Chorus)\n\n2 ${b} (Chorus)`,name,[v1,v2])
paste('припев после каждой строки',`Refrain:\n${hook}\n\n1 Amber tracks [Refrain]\nCopper maps [Refrain]\n\n2 ${b}`,name,
  [refrain,['Verse 1','Amber tracks [Refrain]\nCopper maps'],refrain,v2])
paste('слова припева ниже первой ссылки',`Verse 1\n${a}\n\nChorus\n\nVerse 2\n${b}\n\nChorus\n${hook}`,name,[v1,chorus,v2,chorus])
paste('заголовок припева дважды подряд',`Verse 1\n${a}\n\nChorus\n\nChorus\n${hook}`,name,[v1,chorus])

for (const short of ['Пр. ','Пр: ','пр. ','Пр - ','Пр. — ']) for (const numbers of [['1. ','2. '],['1 куп. ','2 куп. ']]) {
  const titles = numbers[0] === '1. ' ? ['Verse 1','Verse 2'] : ['1 Куплет','2 Куплет']
  paste('слова сразу за сокращением · '+short+numbers[0],
    `${numbers[0]}${ru[0]}\n\n${short}${refrainRu[1]}\n\n${numbers[1]}${ru[1]}\n\nПр.`,
    'Поезда',[[titles[0],ru[0]],refrainRu,[titles[1],ru[1]],refrainRu])
}

paste('сокращение с числом повторов',`${ru[0]}\n\nПр. ${refrainRu[1]}\n\n${ru[1]}\n\nПр. (2 р.)`,
  'Поезда',[['Verse 1',ru[0]],refrainRu,['Verse 2',ru[1]],refrainRu])
paste('сокращение с двоеточием один раз',`${ru[0]}\n\nПр: ${refrainRu[1]}\n\n${ru[1]}`,
  'Поезда',[['Verse 1',ru[0]],refrainRu,['Verse 2',ru[1]]])
paste('другое название припева без слов',`1. ${a}\n\nRefrain:\n${hook}\n\n2. ${b}\n\nChorus`,name,[v1,refrain,v2,chorus])

// Припев записан ещё раз
const wide = 'Pin a button to the north, my friend\nTrace a paper moon'
for (const text of [wide.replace(',',''),wide.toUpperCase(),wide.replace(' ','  '),wide.replace(',',' —'),'Oh, '+wide]) {
  const first = ['Chorus',wide], last = ['Chorus',text]
  paste('тот же припев · '+JSON.stringify(text.slice(0,24)),`Verse 1\n${a}\n\nChorus\n${wide}\n\nVerse 2\n${b}\n\nChorus\n\n${text}`,
    name,[v1,first,v2,last])
  paste('тот же припев без заголовков · '+JSON.stringify(text.slice(0,24)),`${a}\n\nChorus:\n\n${wide}\n\n${b}\n\nChorus:\n\n${text}\n\n${c}`,
    name,[v1,first,v2,last,v3])
}
const mirrored = 'Pin a button to the west\nTrace a silver moon'
paste('куплет похож на припев',`${a}\n\nChorus:\n\n${hook}\n\n${mirrored}\n\nChorus:\n\n${b}`,
  name,[v1,chorus,['Verse 2',mirrored],chorus,['Verse 3',b]])
paste('два голоса по очереди',`[Leader]\n\n${a}\n\n[All]\n\n${hook}\n\n[Leader]\n\n${b}\n\n[All]\n\n${c}`,
  name,[['Leader',a],['All',hook],['Leader',b],['All',c]])

// Припев из двух строф в песне без заголовков у куплетов
const second = 'Button up the evening coat\nCount the paper stars'
const full = [chorus,['Chorus',second]]
paste('две строфы припева перед мостом',`${a}\n\n[Chorus]\n${hook}\n\n${second}\n\n[Bridge]\n${c}\n\n[Chorus]`,
  name,[v1,...full,['Bridge',c],...full])
paste('две строфы припева и новый куплет',`${a}\n\nChorus\n${hook}\n\n${second}\n\n${b}\n\nChorus\n\n${c}\n\nChorus`,
  name,[v1,...full,v2,...full,v3,...full])
paste('припев из двух строф каждый раз целиком',[a,b,c].map(v=>`${v}\n\nChorus:\n${hook}\n\n${second}`).join('\n\n'),
  name,[v1,...full,v2,...full,v3,...full])
paste('куплет из двух строф после припева',`${a}\n\n${b}\n\nChorus\n${hook}\n\n${c}\n\n${second}\n\nChorus`,
  name,[v1,['Verse 1',b],chorus,['Verse 2',c],['Verse 2',second],chorus])

const rise = ['Pre Chorus','Shake the morning awake\nTurn the handle round']
for (const between of ['\n','\n\n']) paste('предприпев между куплетом и припевом · '+JSON.stringify(between),
  `${a}\n\nPre-Chorus${between}${rise[1]}\n\nChorus${between}${hook}\n\n${b}\n\nPre-Chorus\n\nChorus\n\n${c}\n\nPre-Chorus\n\nChorus`,
  name,[v1,rise,chorus,v2,rise,chorus,v3,rise,chorus])
for (const solo of ['Instrumental','[Interlude]','Instrumental\nG D Em C']) paste('куплет после проигрыша · '+solo,
  `${a}\n\nChorus:\n${hook}\n\n${solo}\n\n${b}\n\nChorus\n\n${solo}\n\n${c}\n\nChorus`,name,[v1,chorus,v2,chorus,v3,chorus])

// Числа, которые не нумеруют куплеты
const hands = '2 Hands on copper maps\nFold the hills'
paste('число в начале первого куплета',`Verse 1\n${hands}\n\nVerse 2\n${b}`,name,[['Verse 1',hands],v2])
paste('число в начале второй строфы куплета',`Verse 1\n${a}\n\n${hands}\n\nVerse 2\n${b}`,name,[v1,['Verse 1',hands],v2])
paste('число в начале припева',`1. ${a}\n\nChorus\n${hands}\n\n2. ${b}\n\nChorus`,name,[v1,['Chorus',hands],v2,['Chorus',hands]])
paste('номер страницы в конце',`1. ${a}\n\n2. ${b}\n\n3`,name,[v1,v2,['Verse 2','3']])
for (const number of ['1. ','1 ','7. ']) {
  paste('номер песни с названием над заголовками · '+number,`${number}${name}\n\nVerse 1\n${a}\n\nVerse 2\n${b}`,'',[v1,v2],'',number+name)
  paste('номер песни с названием над номерами · '+number,`${number}${name}\n\n1. ${a}\n\n2. ${b}`,'',[v1,v2],'',number+name)
}
paste('номер песни отдельно',`1\n\nVerse 1\n${a}\n\nVerse 2\n${b}`,'',[v1,v2],'','1')
paste('номера без пустых строк',`1. ${a}\nChorus:\n${hook}\n2. ${b}\nChorus\n3. ${c}\nChorus`,name,order)
paste('номера без пустых строк и пробелов',`1.${ru[0]}\nСнова в пути\n2.«${ru[1]}»\nСнова домой`,'Поезда',
  [['Verse 1',ru[0]+'\nСнова в пути'],['Verse 2',`«${ru[1]}»\nСнова домой`]])
paste('список по строке на пункт','1. Copper maps\n2. Paper moons\n3. Brass boots',name,
  [['Verse 1','1. Copper maps\n2. Paper moons'],['Verse 1','3. Brass boots']])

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
paste('слово по буквам', 'Verse 1\nA-B-C\nAtlas in my sleeve',name,[['Verse 1','A-B-C\nAtlas in my sleeve']])
paste('аккорды через дефис рядом с другими', `Verse 1\nG-D-C\n${a.split('\n')[0]}\nEm-C\n${a.split('\n')[1]}`,name,[v1])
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
