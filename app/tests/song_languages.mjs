import test from 'node:test'
import assert from 'node:assert/strict'
import { defaultPair } from '../frontend/src/presentation/languages/types.ts'
import { guess } from '../frontend/src/presentation/languages/guess.ts'
import { changeOriginal, pairFor, relabel, rowsFrom, savedLanguages, split } from '../frontend/src/presentation/languages/draft.ts'

const row = (id, original, texts) => ({phrase:{id,original,texts}})
test('a new Original applies to the whole song, and the pair follows it', () => {
  const rows = [row(1,'ru',{ru:'Туман',en:'Mist'}), row(2,'en',{en:'Rain'}), row(3,'ru',{ru:'Роса'})]
  const next = relabel(rows,0,'de')
  assert.deepEqual(next.map(r=>r.phrase.texts), [{de:'Туман',en:'Mist'},{en:'Rain'},{de:'Роса'}])
  assert.equal(next[1],rows[1])
  assert.equal(pairFor(next,'ru-en'),'de-en')
  assert.equal(pairFor(next,'en-ru'),'en-de')
  assert.equal(pairFor(rows,'ru-en'),'ru-en')
  assert.equal(pairFor(next,''),'de-en')
})

test('a language that already has words keeps them, and only this slide changes', () => {
  const rows = [row(1,'ru',{ru:'Туман',en:'Mist'}), row(2,'ru',{ru:'Роса',en:'Dew'})]
  const next = relabel(rows,0,'en')
  assert.deepEqual(next.map(r=>r.phrase.original),['en','ru'])
  assert.deepEqual(next[0].phrase.texts,rows[0].phrase.texts)
  assert.equal(pairFor(next,'ru-en'),'ru-en')
})

const bilingual = (text,second) => ({text,style:{composition:{additional:[{text:second}]}}})
test('an added slide takes the languages of the song by their place on the slide', () => {
  const languages = {phrase:{original:'fr',texts:{fr:'Brume',de:'Nebel'}}, pair:'de-fr'}
  for (const slides of [[bilingual('Rose','Gold'),{languages}], [{languages},bilingual('Rose','Gold')]]) {
    const {phrase} = rowsFrom(slides).find(r=>r.slide.text)
    assert.deepEqual(phrase.texts,{de:'Rose',fr:'Gold'})
    assert.equal(phrase.original,'fr')
    assert.equal(savedLanguages(slides).pair,'de-fr')
  }
  const [{phrase}] = rowsFrom([{text:'Rose'},{languages}])
  assert.deepEqual([phrase.original,phrase.texts],['de',{de:'Rose'}])
  const single = {...languages,pair:'fr'}
  assert.deepEqual(rowsFrom([bilingual('Brume','Свет'),{languages:single}])[0].phrase.texts,{fr:'Brume',ru:'Свет'})
})

test('special letter share wins a Cyrillic tie in either direction', () => {
  for (const [ru,other,code] of [['За мостом Қанат рисует туман','Құм үсті','kk'],
    ['В окне Өмүр и облака','Өрүк','ky'],['У ворот Іван и лиса','Її тінь','uk']]) {
    for (const [a,b] of [[ru,other],[other,ru]]) {
      const [{phrase}] = rowsFrom([bilingual(a,b)])
      assert.deepEqual(phrase.texts,{ru,[code]:other})
      assert.equal(phrase.original,a===ru?'ru':code)
    }
  }
})

test('splitting credits keeps both halves disabled with distinct ids', () => {
  const slide = {disabled:true,id:'one',text:'Fog\nGlass',actions:['cue']}
  const [a,b] = split(rowsFrom([slide]),0,{en:3})
  assert.ok(a.slide.disabled && b.slide?.disabled)
  assert.notEqual(a.slide.id,b.slide.id)
  assert.equal(b.slide.actions,undefined)
})

test('язык по буквам всей песни', () => {
  for (const [text,code] of [['','ru'],['Welcome','en'],['Свет','ru'],['Ән','kk'],['Көңілім','kk'],
    ['Өмүр','ky'],['Світ','uk'],['Їх є ґанок','uk'],['빛','ko'],['光の歌','ja'],['光','zh']])
    assert.equal(guess(text),code,text)
})

test('второй текст и сохранённые языки', () => {
  const slide = (text,second) => ({text, style:{composition:{additional:[{text:second}]}}})
  const [a,b] = rowsFrom([slide('Свет','Light'),slide('Қала','City')])
  assert.equal(a.phrase.original,'kk')
  const [english] = rowsFrom([slide('City','Қала')])
  assert.equal(defaultPair([english.phrase],true),'en-kk')
  assert.equal(defaultPair([english.phrase]),'kk-en')
  assert.deepEqual(b.phrase.texts,{kk:'Қала', en:'City'})
  const [row] = rowsFrom([slide('Light','Bright')])
  assert.deepEqual(row.phrase.texts,{en:'Light',ru:'Bright'})
  const phrase = {original:'fr',texts:{fr:'Joie',en:'Joy'}}
  assert.equal(rowsFrom([{languages:{phrase}}])[0].phrase,phrase)
  assert.deepEqual(changeOriginal(phrase,'de').texts,{de:'Joie',en:'Joy'})
  assert.deepEqual(changeOriginal(phrase,'en').texts,phrase.texts)
})
