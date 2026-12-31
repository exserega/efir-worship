import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanText } from '../frontend/src/presentation/editor/cleanText.ts'
import { hasKazakh, lacksKazakh } from '../frontend/src/display/kazakh.ts'
import { nextReload } from '../frontend/src/recovery/reloadDelay.ts'

test('Перенос из Word становится новой строкой, невидимые знаки исчезают', () => {
  assert.equal(cleanText('Раз\vдва\u2028три\r\nчетыре'), 'Раз\nдва\nтри\nчетыре')
  assert.equal(cleanText('\ufeffсло\u00adво\u200b и\u0000 ещё'), 'слово и ещё')
  assert.equal(cleanText('и\u0306'), 'й')
  assert.equal(cleanText('Обычный\tтекст\u00a0— «да»'), 'Обычный\tтекст\u00a0— «да»')
})

test('Казахские буквы отличаются от русских', () => {
  assert.ok(hasKazakh('Құдай') && hasKazakh('ӨЗІҢ'))
  assert.ok(!hasKazakh('Бог есть любовь'))
  assert.ok(lacksKazakh('Russo One') && !lacksKazakh('Montserrat'))
})

test('Страница зала открывается заново всё реже', () => {
  let attempts = null, now = 1_000_000
  const delays = []
  for (let i = 0; i < 5; i++) {
    const next = nextReload(attempts, now)
    delays.push(next.delay)
    attempts = next.attempts
    now += next.delay + 500
  }
  assert.deepEqual(delays, [2000, 5000, 15000, 30000, 30000])
  assert.equal(nextReload(attempts, now + 120_000).delay, 2000)
})
