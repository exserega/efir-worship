import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'

// В Node не загружаем CSS гарнитур.
registerHooks({ resolve(name, context, next) {
  if (name.startsWith('@fontsource')) return { url:'data:text/javascript,', shortCircuit:true }
  return next(name.startsWith('.') && !name.endsWith('.ts') ? name + '.ts' : name, context)
} })

const { dual, fields, fromLegacy } = await import('../frontend/src/display/verseLayout.ts')
const { versePresets } = await import('../frontend/src/scripture/templates/versePresets.ts')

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
