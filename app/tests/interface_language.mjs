import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { english } from '../frontend/src/i18n/en.ts'
import * as ru from '../frontend/src/i18n.ts?russian'

test('Russian remains the default and never rewrites Bible text', () => {
  assert.equal(ru.language, 'ru')
  assert.equal(ru.uiText('Настройки'), 'Настройки')
  assert.equal(ru.uiText(' Повторить ', 'redo'), ' Повторить ')
})

test('the first start follows the system language and a saved choice wins', async () => {
  const saved = {}
  globalThis.window = {}
  globalThis.location = { search: '' }
  globalThis.localStorage = { getItem: key => saved[key] ?? null }
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  try {
    for (const [index, [system, choice, expected]] of [
      ['en-US', undefined, 'en'], ['pt-BR', undefined, 'en'], ['ru-RU', undefined, 'ru'], ['kk-KZ', undefined, 'ru'],
      ['ru-RU', 'en', 'en'], ['en-US', 'ru', 'ru'],
    ].entries()) {
      Object.defineProperty(globalThis, 'navigator', { value: { language: system }, configurable: true })
      saved['efir-ui-language'] = choice
      const desk = await import(`../frontend/src/i18n.ts?system=${index}`)
      assert.equal(desk.language, expected, `${system} with ${choice}`)
    }
  } finally {
    if (original) Object.defineProperty(globalThis, 'navigator', original)
    else delete globalThis.navigator
    delete globalThis.localStorage
    delete globalThis.location
    delete globalThis.window
  }
})

async function inEnglish(check) {
  globalThis.window = {}
  globalThis.location = { search: '?lang=en' }
  try {
    const en = await import('../frontend/src/i18n.ts?english')
    assert.equal(en.language, 'en')
    await check(en)
  } finally {
    delete globalThis.location
    delete globalThis.window
  }
}

test('English translates known labels and preserves surrounding spaces', () => inEnglish(({ uiText }) => {
  assert.equal(uiText('  Библия '), '  Bible ')
  assert.equal(uiText('Библия · Моя заметка'), 'Библия · Моя заметка')
  assert.equal(uiText('constructor'), 'constructor')
  assert.equal(uiText(' Повторить ', 'redo'), ' Redo ')
  assert.equal(uiText('Повторить', 'play'), 'Replay')
  assert.equal(uiText('Повторить', 'unknown'), 'Retry')
  assert.equal(uiText('Отменить', 'cancel'), 'Cancel')
  assert.equal(uiText('Отменить'), 'Undo')
  assert.equal(uiText('Адрес', 'web'), 'Address')
  assert.equal(uiText('Адрес'), 'Reference')
  assert.equal(uiText('В', 'height'), 'H')
  assert.equal(uiText('Ш'), 'W')
}))

test('slide numbers preserve Russian spacing and use a compact English sign', () => inEnglish(en => {
  assert.equal(ru.numberSign + 3, '№3')
  assert.equal(ru.numberLabel + 3, '№ 3')
  assert.equal(en.numberLabel + 3, '#3')
  assert.equal(en.numberSign + [2, 3].join(en.uiText(' или №')), '#2 or #3')
  assert.equal(en.uiText('Текущему слайду (№') + 3 + ')', 'Current slide (#3)')
}))

test('counts follow the language of the desk', () => inEnglish(async en => {
  const values = [0, 1, 2, 5, 11, 21, 22, 101]
  const songs = desk => values.map(n => desk.countLabel(n, ...['песня', 'песни', 'песен'].map(s => desk.uiText(s))))
  assert.deepEqual(songs(ru), ['0 песен', '1 песня', '2 песни', '5 песен', '11 песен', '21 песня', '22 песни', '101 песня'])
  assert.deepEqual(songs(en), ['0 songs', '1 song', '2 songs', '5 songs', '11 songs', '21 songs', '22 songs', '101 songs'])
  assert.equal(en.countLabel(21, 'slide', 'slides'), '21 slides')
  assert.equal(en.countLabel(1, en.uiText('стр.', 'one'), en.uiText('стр.')), '1 line')
  const { evidenceLabel } = await import('../frontend/src/scripture/evidence.ts?english')
  const quote = consecutive => evidenceLabel({ quote_stats: { test: { exact: true, consecutive } } }, 'test')
  assert.match(quote(1), /1 word in a row$/)
  assert.match(quote(21), /21 words in a row$/)
}))

test('song corrections always produce Cyrillic letters', () => inEnglish(async () => {
  const { correctLetters } = await import('../frontend/src/presentation/care/songLetters.ts?english')
  assert.equal(correctLetters('Гоcподь\nLord'), 'Господь\nLord')
  assert.equal(correctLetters('ЖaceiopxyABCEHIKMOPTXY'), 'ЖасеіорхуАВСЕНІКМОРТХУ')
  assert.equal(correctLetters('Ж English'), 'Ж English')
}))

test('saved media looks keep their names even when a name matches a translated preset', () => inEnglish(async () => {
  const { lookOptions } = await import('../frontend/src/media/looks.ts?english')
  const options = lookOptions({ 'Dark background': { brightness: 25 }, 'Размер': { brightness: 50 } })
  assert.deepEqual(options.filter(o => o.name === 'Dark background').map(o => o.look.brightness), [52, 25])
  assert.equal(options.at(-1).name, 'Размер')
}))

test('transition groups have stable ids and English labels', () => inEnglish(async () => {
  const { transitionGroups, transitions } = await import('../frontend/src/media/options.ts?english')
  assert.deepEqual(transitionGroups.all.effects, Object.keys(transitions))
  assert.equal(transitionGroups.all.label, 'All')
  for (const { label, effects } of Object.values(transitionGroups)) {
    assert.doesNotMatch(label, /[а-яё]/i)
    assert.ok(effects.length && effects.every(id => Object.hasOwn(transitions, id)))
  }
}))

test('phone camera follows the phone language, including the missing QR message', () => {
  const html = readFileSync(new URL('../backend/live/phone.html', import.meta.url), 'utf8')
  const script = html.split('<script>')[1].split('</script>')[0]
  for (const language of ['ru-RU', 'be', 'kk-KZ', 'ky', 'tg', 'uz-Latn', 'en-US', 'fr', 'pt-BR']) {
    const russian = /^(ru|be|kk|ky|tg|uz)\b/.test(language)
    const elements = {}
    const document = { documentElement: {}, querySelector: key => elements[key] ??= {}, createElement: () => ({ getContext() {} }) }
    runInNewContext(script, { document, window: {}, location: { hash: '' }, history: { replaceState() {} },
      navigator: { language }, clearTimeout, clearInterval })
    assert.equal(document.documentElement.lang, russian ? 'ru' : 'en', language)
    assert.equal(elements['#start'].textContent, russian ? 'Включить камеру' : 'Turn on camera')
    assert.equal(elements.p.textContent, russian ? 'Отсканируйте QR в настройках видеоввода.' : 'Scan the QR code in the video input settings.')
  }
})

test('live input status messages have English translations', () => inEnglish(({ uiText }) => {
  const live = new URL('../backend/live/', import.meta.url)
  for (const name of ['api.py', 'web.py', 'phone.py', 'ndi.py']) {
    const source = readFileSync(new URL(name, live), 'utf8')
    for (const [, status] of source.matchAll(/\.status\("([^"]+)"/g)) {
      assert.doesNotMatch(uiText(status), /[а-яё]/i, status)
    }
  }
}))

test('all explicit UI labels have English translations', () => {
  const root = fileURLToPath(new URL('../frontend/src/', import.meta.url))
  const missing = new Set()
  for (const name of readdirSync(root, { recursive: true })) {
    if (name.endsWith('.css')) {
      const css = readFileSync(join(root, name), 'utf8')
      assert.doesNotMatch(css, /content:\s*['"][^'"\n]*[а-яё]/i, name)
      continue
    }
    if (!/\.tsx?$/.test(name)) continue
    const source = readFileSync(join(root, name), 'utf8')
    const calls = /uiText\(("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(?:,\s*['"](\w+)['"])?\)/g
    for (const [, literal, sense] of source.matchAll(calls)) {
      const key = literal.startsWith('"') ? JSON.parse(literal) : literal.slice(1, -1).replaceAll("\\'", "'")
      const label = key.trim() + (sense ? '|' + sense : '')
      if (!english[label]?.trim() || /[а-яё]/i.test(english[label].replace('Эфир — Писание', ''))) missing.add(label)
    }
  }
  assert.deepEqual([...missing], [])
})
