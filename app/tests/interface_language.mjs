import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { english, serverTemplates } from '../frontend/src/i18n/en.ts'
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
  assert.equal(en.uiText('Текущему слайду (') + en.numberLabel + 3 + ')', 'Current slide (#3)')
}))

test('quotes and built-in theme names follow the desk language', () => inEnglish(en => {
  assert.equal(ru.closingQuote, '»')
  assert.equal(en.uiText('Выход «') + 'Audience' + en.closingQuote, 'Output “Audience”')
  assert.notEqual(en.uiText('Импульс'), en.uiText('Пульс'))
  assert.equal(en.uiText('Обводка'), 'Outline')
  assert.equal(en.uiText('Контур'), 'Outline')
  assert.equal(en.uiText('Контур','hollow'), 'Hollow')
  assert.equal(en.uiText('Подложка'), en.uiText('Фон'))
  assert.equal(en.uiText('В программе'), 'In program')
  for (const value of Object.values(english)) assert.doesNotMatch(value, /[«»]/)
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

test('clocks on the screens follow the desk language', () => inEnglish(en => {
  const time = new Date(2027, 0, 3, 14, 5, 9).getTime()
  assert.equal(ru.clockLabel(time), '14:05:09')
  assert.equal(en.clockLabel(time).replace(/\s/g, ' '), '2:05:09 PM')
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

test('English desk starts with Berean and empty lyrics use English', () => inEnglish(async () => {
  const { preferredEdition } = await import('../frontend/src/bible/edition.ts')
  const { guess } = await import('../frontend/src/presentation/languages/guess.ts')
  assert.equal(preferredEdition(), 'Berean Standard Bible (BSB)')
  assert.equal(guess(''), 'en')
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

test('English keys are still present in the desk or server sources', () => {
  const files = []
  for (const folder of ['frontend/src','backend','asr','scripture']) {
    const root = fileURLToPath(new URL('../'+folder+'/',import.meta.url))
    for (const name of readdirSync(root,{recursive:true})) {
      if (!/\.(?:tsx?|jsx?|py|html|css|ps1|json|txt|svg)$/.test(name) || /^i18n[\\/]en\.ts$/.test(name)) continue
      files.push(readFileSync(join(root,name),'utf8'))
    }
  }
  const source = files.join('\n').replace(/\\n/g,'\n').replace(/\\(["'])/g,'$1')
  assert.deepEqual(Object.keys(english).filter(key=>!source.includes(key.replace(/\|\w+$/,''))),[])
})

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
    if (name !== 'i18n.ts' && !/^i18n[\\/]en\.ts$/.test(name)) {
      assert.doesNotMatch(source, /}»|(?<!uiText\()["']»/, name)
    }
    const calls = /uiText\(("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')(?:,\s*['"](\w+)['"])?\)/g
    for (const [, literal, sense] of source.matchAll(calls)) {
      const key = literal.startsWith('"') ? JSON.parse(literal) : literal.slice(1, -1).replaceAll("\\'", "'")
      const label = key.trim() + (sense ? '|' + sense : '')
      if (!english[label]?.trim() || /[а-яё]/i.test(english[label].replace('Эфир — Писание', ''))) missing.add(label)
    }
  }
  assert.deepEqual([...missing], [])
})

test('server errors with values and voice notices all have English versions', () => inEnglish(({serverText})=>{
  const templates = new Set()
  for (const name of ['audio_hub','database_backup','media','mybible','propresenter','song_care','voice_suggestions']) {
    // Python joins adjacent literals, including the two halves of the media drive warning.
    const source = readFileSync(new URL('../backend/'+name+'.py',import.meta.url),'utf8')
      .replace(/(["'])\s+f?\1/g,'')
    const messages = source.matchAll(/(?:self\.notice\s*=\s*\(?\s*f?|\bf)(?:"([^"\n]*)"|'([^'\n]*)')/g)
    let found = 0
    for (const [,double,single] of messages) {
      const text = double ?? single
      if (!/[а-яё]/i.test(text)) continue
      found++
      let n = 0
      const message = text.replace(/\{[^}]+\}/g,()=>'$&'+(++n))
      if (n) templates.add(text.replace(/\{[^}]+\}/g,'{}'))
      const result = serverText(message)
      const context = name+'.py · '+text
      assert.match(result, /[a-z]/i, context)
      assert.doesNotMatch(result, /[а-яё]|\{\}/i, context)
      assert.deepEqual(result.match(/\$&\d+/g),message.match(/\$&\d+/g),context)
    }
    assert.ok(found, name)
  }
  assert.deepEqual(templates,new Set(serverTemplates.map(([source])=>source)))
}))

test('server messages preserve names, translate channel and backup details, and require a full match', () => inEnglish(({serverText})=>{
  assert.match(serverText('Dante уже используется. Выберите Python, левый канал.'),/Python.*left/i)
  assert.match(serverText('Dante уже используется. Выберите Efir.Audio, правый канал.'),/Efir.Audio.*right/i)
  assert.doesNotMatch(serverText('Не удалось сохранить копию базы перед обновлением. Копия базы не прошла проверку'), /[а-яё]/i)
  assert.match(serverText('Сообщение «Эфир — Писание» не найдено.'), /“Эфир — Писание”/)
  assert.equal(serverText('Настройки'),'Settings')
  const title = 'Песня «Настройки» изменилась. Обновите проверку.'
  assert.ok(serverText(title).includes('“Настройки”'))
  assert.equal(ru.serverText(title),title)
  assert.equal(serverText('Слова: '+title),'Слова: '+title)
}))
