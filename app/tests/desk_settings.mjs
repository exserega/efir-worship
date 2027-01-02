import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
registerHooks({ resolve: (name, context, next) => next(name === './http' ? './http.ts' : name, context) })
const { mergeValues, readValues, transferable } = await import('../frontend/src/transport/deskSettings.ts')
const { describeUsage } = await import('../frontend/src/transport/usage.ts')

test('Переносятся настройки, черновики остаются в окне', () => {
  assert.equal(transferable('efir-startup-applied'), false)
  for (const key of ['efir-show-keys', 'efir.dock.view', 'efir-output-music', 'efir.timer.step.1']) assert.ok(transferable(key), key)
  for (const key of ['efir.phrases.v1.a.b', 'efir.transitions.media', 'efir-recent-colors', 'other']) assert.ok(!transferable(key), key)
  const items = [['efir-show-keys', 'x'], ['other', 'y'], ['efir.dock.view', 'я'.repeat(200_001)]]
  assert.deepEqual(readValues({ length:3, key:i => items[i][0], getItem:key => items.find(item => item[0] === key)[1] }), { 'efir-show-keys':'x' })
})

test('Второе окно меняет только свои правки', () => {
  assert.deepEqual(mergeValues({ a:'1', b:'2' }, { a:'0', b:'0' }, { a:'5', b:'0', c:'3' }), { a:'5', b:'2', c:'3' })
  assert.deepEqual(mergeValues({ a:'1', b:'2' }, { a:'1' }, {}), { b:'2' })
  assert.deepEqual(mergeValues({}, { a:'1' }, { a:'1' }), { a:'1' })
})

test('Подтверждение называет не больше трёх презентаций', () => {
  const item = (title, ...slides) => ({ presentation_id:title, title, slides })
  assert.equal(describeUsage([]), '')
  assert.match(describeUsage([item('Песня', 2, 5)]), /«Песня» 2, 5\. Слайды останутся/)
  assert.match(describeUsage(['а', 'б', 'в', 'г', 'д'].map(t => item(t, 1))), /«в» 1; и ещё 2\./)
})
