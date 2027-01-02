import test from 'node:test'
import assert from 'node:assert/strict'
import { preferredFirst } from '../frontend/src/bible/preferredFirst.ts'
import { preferredEdition, spokenEdition } from '../frontend/src/bible/edition.ts'
import { looksLikeReference } from '../frontend/src/presentation/find/reference.ts'
import { foundSlide } from '../frontend/src/presentation/find/foundSlide.ts'
import { matchesWord } from '../frontend/src/matchesWord.ts'

const bsb = 'Berean Standard Bible (BSB)'
const asv = 'American Standard Version'
const verse = (reference, translation) => ({reference, translation})

test('ручной выбор важнее сохранённого перевода', () => {
  assert.equal(preferredEdition(), 'Синодальный перевод')
  globalThis.localStorage = {getItem: () => asv}
  try {
    assert.equal(preferredEdition(), asv)
    assert.equal(preferredEdition(bsb), bsb)
    assert.equal(preferredEdition('', [bsb]), bsb)
    assert.equal(preferredEdition('', ['Новый', 'Синодальный перевод'], 'ru'), 'Синодальный перевод')
    assert.equal(preferredEdition('Синодальный перевод', ['World English Bible Updated', bsb], 'en'), bsb)
  } finally { delete globalThis.localStorage }
})

for (const reference of ['John 3:16', 'John 3:16–18']) {
  test(reference, () => {
    const a = verse(reference, asv), b = verse(reference, bsb)
    const rows = [a,b]
    assert.deepEqual(preferredFirst(rows, bsb), [b,a])
    assert.deepEqual(rows, [a,b])
  })
}

test('поиск фразы сохраняет порядок мест, даже если в одном нет нужного перевода', () => {
  const first = verse('John 1:1', asv), other = verse('Genesis 1:1', asv)
  const preferred = verse('Genesis 1:1', bsb), last = verse('Mark 1:1', bsb)
  assert.deepEqual(preferredFirst([first,other,last,preferred], bsb), [first,preferred,other,last])
  assert.deepEqual(preferredFirst([first], bsb), [first])
})

test('короткие слова подсвечиваются только целиком', () => {
  for (const [word,term] of [['son','so'],['them','the'],['это','э'],['16','1']])
    assert.equal(matchesWord(word,term), false)
  for (const term of ['so','the','он']) assert.ok(matchesWord(term,term))
  assert.ok(matchesWord('loving','lovi'))
})

test('адрес в общем поиске узнаётся и без номера стиха', () => {
  for (const query of ['John 3:16', 'Rom 8:28-30', '1 Cor 13', 'Psalm 23', 'Пс 22', 'Ин. 3, 16', ' Иоанна 3 16 '])
    assert.ok(looksLikeReference(query), query)
  for (const query of ['amazing grace', '10000 reasons', 'верен Ты', '', '23']) assert.equal(looksLikeReference(query), false, query)
})

test('по речи без выбора берётся издание, где стих есть, а выбранное не подменяется', () => {
  const web = 'World English Bible Updated'
  const installed = [asv,bsb,web]
  assert.equal(spokenEdition([], installed, [asv,bsb,web], 'en'), bsb)
  assert.equal(spokenEdition(['', undefined], installed, [web], 'en'), web)
  assert.equal(spokenEdition([bsb], installed, [web], 'en'), bsb)
  // Русский стих на экране не мешает показать английский по английской речи.
  assert.equal(spokenEdition(['', 'Синодальный перевод'], installed, [web], 'en'), web)
  globalThis.localStorage = {getItem: () => asv}
  try { assert.equal(spokenEdition([], installed, [web], 'en'), asv) }
  finally { delete globalThis.localStorage }
})

test('поиск по строке открывает слайд с этой строкой', () => {
  const slides = [
    {id:'1', text:'Morning light across the valley\nWakes the city from its sleep'},
    {id:'2', text:'We will walk in peace together', style:{composition:{additional:[{text:'Мы пойдём дорогой мира'}]}}},
    {id:'3', text:'Every voice will sing Your praise', languages:{phrase:{texts:{de:'Jede Stimme singt dein Lob'}}}},
    {id:'4', text:'Every voice will sing Your praise'},
    {id:'5', text:'Walk in peace', disabled:true},
  ]
  const song = (sample, term = '') => ({kind:'song', sample, term})
  assert.equal(foundSlide(slides, song('We will walk in peace together'), 'Walk in PEACE'), '2')
  assert.equal(foundSlide(slides, song('Every voice'), 'every voice'), '3')
  assert.equal(foundSlide(slides, song('RU · Мы пойдём'), 'дорогой мира'), '2')
  assert.equal(foundSlide(slides, song('DE · Jede Stimme'), 'singt dein lob'), '3')
  assert.equal(foundSlide(slides, song('Wakes the city', 'valley'), 'acros valey'), '1')
  assert.equal(foundSlide(slides, song('sleep We will walk'), 'its sleep we will walk'), '2')
  assert.equal(foundSlide(slides, song(''), 'every voice'), undefined)
  assert.equal(foundSlide(slides, {kind:'presentation', match:3}, 'every voice'), '4')
  assert.equal(foundSlide(slides, {kind:'presentation', match:-1}, 'Sunday'), undefined)
  assert.equal(foundSlide(slides, {kind:'plan'}, 'every voice'), undefined)
})
