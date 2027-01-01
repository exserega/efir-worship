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
