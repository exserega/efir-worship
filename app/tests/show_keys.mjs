import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assignKey, keyName, keyRefusal, readKeys, usualKeys } from '../frontend/src/presentation/showKeyChoice.ts'

const press = (key, options = {}) => keyRefusal({ key, ctrlKey:false, altKey:false, shiftKey:false, metaKey:false, ...options })

test('Клавиши печати, правки и сочетания не назначаются', () => {
  for (const key of ['ж', 'a', '5', ' ', '+', 'Enter', 'Backspace', 'Delete', 'ArrowRight', 'PageDown', 'F2', 'F12',
    'Escape', 'CapsLock', 'Unidentified', 'toString']) assert.ok(press(key), key)
  assert.match(press('p', { metaKey:true }), /сочетание/)
  assert.match(press('F9', { ctrlKey:true }), /сочетание/)
  for (const key of ['Shift', 'Meta', 'Control']) assert.equal(press(key), undefined)
  for (const key of ['F1', 'F9', 'F13', 'Pause', 'MediaTrackNext', 'AudioVolumeUp']) assert.equal(press(key), '')
})

test('Одна клавиша не ведёт показ в обе стороны', () => {
  assert.deepEqual(assignKey(usualKeys, 'next', 'F8'), { next:'F8', previous:'F9' })
  assert.deepEqual(assignKey(usualKeys, 'previous', 'F9'), { next:'F8', previous:'F9' })
  assert.deepEqual(assignKey(usualKeys, 'next', 'Pause'), { next:'Pause', previous:'F8' })
  assert.deepEqual(assignKey(usualKeys, 'next', 'F9'), usualKeys)
})

test('Повреждённый выбор возвращает F9 и F8', () => {
  for (const raw of [null, '', '{', 'null', '[]', '{"next":"F9"}', '{"next":"a","previous":"F8"}',
    '{"next":"F8","previous":"F8"}', '{"next":"constructor","previous":"F8"}']) assert.deepEqual(readKeys(raw), usualKeys, raw)
  assert.deepEqual(readKeys('{"next":"MediaTrackNext","previous":"Pause"}'), { next:'MediaTrackNext', previous:'Pause' })
})

test('Страница и окно Windows разрешают одни и те же клавиши', () => {
  const source = readFileSync(new URL('../desktop/ShowKeys.cs', import.meta.url), 'utf8')
  const list = source.slice(source.indexOf('Allowed = new[]'), source.indexOf('ToDictionary'))
  const native = [...list.matchAll(/Keys\.(F\d+)/g), ...source.matchAll(/Allowed\["(\w+)"\]/g)].map(match => match[1])
  const page = readFileSync(new URL('../frontend/src/presentation/showKeyChoice.ts', import.meta.url), 'utf8')
  const table = page.slice(page.indexOf('const names'), page.indexOf('for (let number'))
  const expected = [...table.matchAll(/(\w+): '/g)].map(match => match[1])
  for (let number = 1; number <= 24; number++) if (!press('F' + number)) expected.push('F' + number)
  assert.deepEqual(native.toSorted(), expected.toSorted())
  for (const key of native) assert.equal(press(key), '', key)
  assert.equal(keyName('MediaTrackNext'), 'Следующий трек')
})
