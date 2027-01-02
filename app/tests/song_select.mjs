import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareEntry } from '../frontend/src/presentation/catalog/search.ts'
import { songRows, songTitle } from '../frontend/src/presentation/editor/songHeading.ts'
import { allCredits, parseSong, translated } from '../frontend/src/presentation/editor/songBreaks.ts'

test('section words inside lyrics do not consume the line', () => {
  for (const text of ['The bridge is silver', 'A never-ending staircase', 'We break the jars', 'Lanterns never ending',
    'A verse of fog', 'Хор фонарей сияет', '(Break the blue glass)', 'Verse falls across the garden wall:',
    'Chorus (blue) (green)', 'River bridge:', 'A song: Chorus', 'Это наш П.Р.И.П.Е.В — громко']) {
    assert.deepEqual(songRows(text), [{kind:'line', text}], text)
  }
  assert.deepEqual(songRows('Припев: Тихий фонарь, свети'), [
    {kind:'heading', name:'Припев'}, {kind:'line', text:'Тихий фонарь, свети'},
  ])
  assert.deepEqual(songRows('Припев: Тихий фонарь, свети',true), [{kind:'heading',name:'Припев'}])
})

test('section spelling, helper words, one trailing remark and short colon labels', () => {
  for (const [text,name] of [['ПРЕД /// ПРИПЕВ','Предприпев'],['П.Р.И.П.Е.В','Припев'],['1-й куплет','1 Куплет'],
    ['2 вариант припева','2 Припев'],['Verse II','Verse II'],['Припeв 2р.','Припев'],['[У фонаря]','У фонаря'],
    ['Chorus (repeat)','Chorus'],['Припев (2 раза):','Припев'],['Verse 1 (acoustic)','Verse 1'],
    ['Четвёртая строфа','Строфа'],['Final double chorus x2','Chorus'],['Second verse 2x','Verse'],
    ['2. Bridge with glass bells:', '2 Bridge'],['Pre-chorus / Chorus','Pre Chorus'],
    ['//// [INTRO] ////','Intro'],['////[TAG] 2 раза////','Tag'],['||:ПРИПЕВ:|| х2','Припев'],
    ['1) куплет','1 Куплет'],['1st Verse','1 Verse'],['2-я строфа','2 Строфа']]) {
    assert.deepEqual(songRows(text), [{kind:'heading',name}], text)
  }
})

test('title needs a gap and a finished heading, and cannot itself be a heading', () => {
  for (const text of ['Verse 1\n\nChorus\n', '[Fog]\n\nVerse\n', 'Fog\n\nThe bridge is silver\n',
    'Fog\n\nVerse', 'Fog\nVerse\n']) assert.equal(songTitle(text),undefined,text)
  const text = '[Blue glass]\r\nMist'
  assert.deepEqual(songTitle('\u200b\r\nFog\r\n\u00a0\u200b\r\n'+text),{title:'Fog',text})
})

test('CCLI between sections preserves headings and merges separate credits', () => {
  const text = 'Writer\nCCLI Song # 42\nVerse 1\nSilver fog\nCCLI License # 1\nChorus: Mist\n\u00a0\u200b\nArtist\nCCLI Song # 7'
  const {lines, credits} = parseSong(text,'')
  assert.deepEqual(lines.map(l=>l.text), ['Silver fog','Mist'])
  assert.deepEqual(lines.map(l=>l.section), ['Verse 1','Chorus'])
  assert.equal(credits.disabled,true)
  assert.deepEqual(credits.text.split(/\n+/), ['Writer','CCLI Song # 42','CCLI License # 1','Artist','CCLI Song # 7'])
})

test('translation ignores SongSelect credits too', () => {
  assert.deepEqual(translated('Verse\nGlass bells\n\n'+credit),['Glass bells'])
})

test('credits of the translation join the credits of the song', () => {
  const own = parseSong('Glass bells\n\nWriter\nCCLI Song # 42','').credits
  const other = 'Тихий звон\n\nTranslator\nCCLI Song # 43'
  assert.equal(allCredits(own,other).text,'Writer\nCCLI Song # 42\n\nTranslator\nCCLI Song # 43')
  assert.ok(allCredits(undefined,other).disabled)
  assert.equal(allCredits(own,'Тихий звон'),own)
  assert.equal(allCredits(own,'Тихий звон\n\nWriter\nCCLI Song # 42'),own)
  assert.equal(allCredits(undefined,''),undefined)
})

test('a paste with neither a heading nor a blank before CCLI keeps the words', () => {
  const text = 'Cobalt wind\nLantern fog\nCCLI License # 9'
  assert.deepEqual(translated(text),['Cobalt wind','Lantern fog'])
  const song = parseSong(text,'Verse')
  assert.equal(song.pairs,2)
  assert.equal(song.credits.text,'CCLI License # 9')
})

const lyrics = 'Verse 1\nRain above the garden\nChorus 1\nLight across the gate\nMisc 1\nA lantern at noon'
const credit = 'Example Writer\nCCLI Song # 1234567\n© 2006 Example Publisher\nFor use solely with the SongSelect® Terms of Use.\n\nCCLI License # 123456'

test('название и один пропускаемый слайд со всеми данными SongSelect', () => {
  const input = 'Lantern\n\n'+lyrics+'\n\n'+credit
  const draft = songTitle(input)
  assert.equal(draft.title,'Lantern')
  assert.equal(songTitle(lyrics),undefined)
  assert.equal(songTitle('Lantern\n\nA line of words'),undefined)
  for (const count of [0,1,2,4]) {
    const {frames} = prepareEntry({id:'',...draft},count)
    assert.deepEqual(frames.map(f=>f.section),['Verse 1','Chorus 1','Misc 1','Авторы и лицензия'])
    assert.equal(frames.at(-1).disabled,true)
    assert.equal(frames.at(-1).text,credit)
    assert.equal(frames[2].text,'A lantern at noon')
  }
})

test('каждый маркер начинает сведения с начала абзаца', () => {
  for (const marker of ['CCLI Song # 123','CCLI License # 456','For use solely with the SongSelect® Terms of Use.']) {
    const end = 'Writer\r\n'+marker
    const {frames} = prepareEntry({id:'',title:'Sky',text:'Verse 1\r\nRain\r\n \r\n'+end})
    assert.equal(frames.length,2)
    assert.equal(frames[1].text,end)
  }
})

test('текст без служебных строк остаётся на слайдах', () => {
  const text = 'Lantern\n\nVerse 1\nA copyright on the wall\nA circle © of gold'
  const {frames} = prepareEntry({id:'',title:'Existing title',text})
  assert.equal(frames[0].text,'Lantern')
  assert.equal(frames[1].text,'A copyright on the wall\nA circle © of gold')
  assert.ok(frames.every(frame=>!frame.disabled))
})
