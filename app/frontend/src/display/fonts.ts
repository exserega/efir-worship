import '@fontsource-variable/montserrat'
import '@fontsource-variable/commissioner'
import '@fontsource-variable/sofia-sans'
import '@fontsource-variable/sofia-sans-extra-condensed'
import '@fontsource-variable/finlandica'
import '@fontsource-variable/yanone-kaffeesatz'
import '@fontsource-variable/noto-serif-display'
import '@fontsource-variable/noto-serif-display/wght-italic.css'
import '@fontsource/bad-script'
import '@fontsource/zen-kaku-gothic-new/cyrillic-400.css'
import '@fontsource/zen-kaku-gothic-new/cyrillic-700.css'
import '@fontsource/zen-kaku-gothic-new/latin-400.css'
import '@fontsource/zen-kaku-gothic-new/latin-700.css'
import '@fontsource-variable/manrope'
import '@fontsource-variable/onest'
import '@fontsource-variable/unbounded'
import '@fontsource-variable/oswald'
import '@fontsource-variable/playfair-display'
import '@fontsource-variable/caveat'
import '@fontsource-variable/golos-text'
import '@fontsource-variable/rubik'
import '@fontsource-variable/comfortaa'
import '@fontsource-variable/bitter'

import '@fontsource-variable/lora'
import '@fontsource-variable/merriweather'
import '@fontsource-variable/roboto-condensed'
import '@fontsource/pacifico'
import '@fontsource/amatic-sc'
import '@fontsource/amatic-sc/700.css'
import '@fontsource/pt-sans'
import '@fontsource/pt-sans/700.css'
import '@fontsource/pt-serif'
import '@fontsource/pt-serif/700.css'
import '@fontsource/lobster'
import '@fontsource/marck-script'
import '@fontsource/russo-one'
import '@fontsource/rubik-mono-one'
import '@fontsource/press-start-2p'
import '@fontsource/alumni-sans'
import '@fontsource/alumni-sans/700.css'

import '@fontsource-variable/bitter/wght-italic.css'
import '@fontsource-variable/lora/wght-italic.css'
import '@fontsource-variable/merriweather/wght-italic.css'
import '@fontsource-variable/montserrat/wght-italic.css'
import '@fontsource-variable/playfair-display/wght-italic.css'
import '@fontsource-variable/roboto-condensed/wght-italic.css'
import '@fontsource-variable/rubik/wght-italic.css'
import '@fontsource/pt-serif/400-italic.css'
import '@fontsource/pt-serif/700-italic.css'
import '@fontsource/pt-sans/400-italic.css'
import '@fontsource/pt-sans/700-italic.css'
import '@fontsource/alumni-sans/400-italic.css'
import '@fontsource/alumni-sans/700-italic.css'

const variableFonts = [
  'Commissioner', 'Sofia Sans', 'Sofia Sans Extra Condensed', 'Finlandica', 'Yanone Kaffeesatz', 'Noto Serif Display',
  'Lora', 'Merriweather', 'Roboto Condensed',
  'Montserrat', 'Manrope', 'Onest', 'Unbounded', 'Oswald', 'Playfair Display',
  'Caveat', 'Golos Text', 'Rubik', 'Comfortaa', 'Bitter',
]

export const bundledFonts = [
  'Bad Script', 'Zen Kaku Gothic New',
  ...variableFonts, 'Pacifico', 'Amatic SC', 'PT Sans', 'PT Serif', 'Lobster', 'Marck Script',
  'Russo One', 'Rubik Mono One', 'Press Start 2P', 'Alumni Sans',
]

const localFaces = new Map<string, FontFace>()
export function localFace(name: string, retry = false) {
  const key = name.match(/ · ([a-f0-9]{64})$/)?.[1]
  if (!key) return
  // Файл мог отсутствовать при открытии слайда и появиться после ручного импорта.
  const previous = localFaces.get(key)
  if (retry && previous?.status === 'error') {
    document.fonts.delete(previous)
    localFaces.delete(key)
  }
  if (!localFaces.has(key)) {
    const face = new FontFace('Efir-' + key, 'url("/api/fonts/local/' + key + '")')
    document.fonts.add(face)
    localFaces.set(key, face)
  }
  return localFaces.get(key)
}

export function fontLabel(name: string) {
  return name.replace(/ · [a-f0-9]{64}$/, '')
}

const aliases = new Map([
  ['segoe', 'Segoe UI'], ['arial', 'Arial'], ['georgia', 'Georgia'],
  ['montserrat-regular', 'Montserrat'], ['drukwidecyr-medium', 'Druk Wide Cyr'],
  ...bundledFonts.map((font): [string, string] => [font.toLowerCase(), font]),
])

export function fontName(name: string) {
  return aliases.get(name.toLowerCase()) ?? name
}

export function fontFamily(name: string) {
  const font = fontName(name)
  if (font === 'Druk Wide Cyr') return '"Efir Druk Wide", "Druk Wide Cyr", Arial, sans-serif'
  const family = variableFonts.includes(font) ? font + ' Variable' : localFace(font)?.family ?? font
  return '"' + family.replace(/["\\\r\n]/g, '') + '", Arial, sans-serif'
}
