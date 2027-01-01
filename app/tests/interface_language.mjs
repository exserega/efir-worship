import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { english } from '../frontend/src/i18n/en.ts'
import { language, uiText } from '../frontend/src/i18n.ts'

test('Russian remains the default and never rewrites Bible text', () => {
  assert.equal(language, 'ru')
  assert.equal(uiText('Настройки'), 'Настройки')
})

test('English translates known labels and preserves surrounding spaces', async () => {
  globalThis.window = {}
  globalThis.location = { search: '?lang=en' }
  try {
    const en = await import('../frontend/src/i18n.ts?english')
    assert.equal(en.language, 'en')
    assert.equal(en.uiText('  Библия '), '  Bible ')
    assert.equal(en.uiText('Библия · Моя заметка'), 'Библия · Моя заметка')
    assert.equal(en.uiText('constructor'), 'constructor')
  } finally {
    delete globalThis.location
    delete globalThis.window
  }
})

test('all explicit UI labels have English translations', () => {
  const root = fileURLToPath(new URL('../frontend/src/', import.meta.url))
  const missing = new Set()
  for (const name of readdirSync(root, { recursive: true })) {
    if (!/\.tsx?$/.test(name)) continue
    const source = readFileSync(join(root, name), 'utf8')
    for (const [, literal] of source.matchAll(/uiText\(("(?:[^"\\]|\\.)*")\)/g)) {
      const label = JSON.parse(literal).trim()
      if (!english[label]?.trim() || /[а-яё]/i.test(english[label].replace('Эфир — Писание', ''))) missing.add(label)
    }
  }
  assert.deepEqual([...missing], [])
})
