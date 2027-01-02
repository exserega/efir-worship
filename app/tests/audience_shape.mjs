import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// В Node не загружаем CSS гарнитур.
registerHooks({ resolve(name, context, next) {
  if (name.startsWith('@fontsource')) return { url:'data:text/javascript,', shortCircuit:true }
  return next(name.startsWith('.') && !name.endsWith('.ts') ? name + '.ts' : name, context)
} })

const { single, dual, fields, fromLegacy, displayVerse, layoutFor } = await import('../frontend/src/display/verseLayout.ts')
const { versePresets } = await import('../frontend/src/scripture/templates/versePresets.ts')

test('a single unthemed verse and its reference fit together on a transparent region', () => {
  assert.ok(single)
  assert.deepEqual([single.x,single.y,single.width,single.height], [7,8,86,84])
  assert.equal(single.font, 'Georgia')
  assert.equal(single.color, '#ffffff')
  assert.equal(single.align, 'center')
  assert.equal(single.vertical, 'center')
  assert.ok(Math.abs(single.size - 1920 * .058) < 1)
  assert.equal(single.reference, 'below')
  assert.ok(single.reference_size < single.size / 2)
  assert.equal(single.background_enabled, false)
})

test('only audience and stage fall back to single, behind themes and parallel verses', () => {
  const verse = {kind:'scripture', text:'Verse', reference:'John 1:1'}
  for (const surface of ['audience','stage','obs']) {
    assert.equal(layoutFor(verse,surface), surface === 'obs' ? undefined : single)
    const parallel = {...verse,parallel_text:'Second'}
    assert.equal(layoutFor(parallel,surface), dual)
    const theme = {...dual,size:72}
    assert.equal(layoutFor({...parallel,verse_templates:{[surface]:theme}},surface), theme)
    assert.equal(layoutFor({...verse,kind:'song'},surface), undefined)
  }
})

test('only ASV display copies drop brackets, including the parallel column', () => {
  const asv = 'American Standard Version 1901 (ASV)'
  const original = { text:'[even] [his]', translation:asv, reference:'John 1:1',
    parallel_text:'[his]', parallel_translation:'Other' }
  const shown = displayVerse(original)
  assert.equal(shown.text, 'even his')
  assert.equal(shown.parallel_text, '[his]')
  assert.equal(original.text, '[even] [his]')
  const second = displayVerse({...original,translation:'Other',parallel_translation:asv})
  assert.equal(second.text, original.text)
  assert.equal(second.parallel_text, 'his')
})

test('the desk, legacy layouts and new presets follow the audience shape only', async () => {
  const { frameHeight, applyAudienceShape } = await import('../frontend/src/display/audienceShape.ts')
  const css = new Map()
  const style = { setProperty:(key,value) => css.set(key,value) }
  assert.equal(frameHeight('audience'), 1080)
  const saved = Object.values(versePresets('audience'))[0]
  for (const [shape,height] of [['16:10',1200],['4:3',1440],['16:9',1080],['8:3',720],[undefined,1080]]) {
    applyAudienceShape(shape,style)
    assert.equal(css.get('--audience-ratio'), '1920 / ' + height)
    for (const surface of ['audience','stage','obs']) {
      const expected = surface === 'audience' ? height : 1080
      assert.equal(frameHeight(surface), expected)
      assert.equal(fromLegacy(dual,surface).height, expected)
      for (const theme of Object.values(versePresets(surface))) {
        assert.equal(theme.composition.width, 1920)
        assert.equal(theme.composition.height, expected)
      }
    }
    assert.equal(fields(saved,{reference:'John 1:1',text:'Verse'},'audience').height, 1080)
  }
})
