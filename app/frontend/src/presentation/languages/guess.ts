import { language } from '../../i18n.ts'

const defaults = language === 'ru' ? ['ru','kk','en','ky'] : ['en','ru','kk','ky']
export const choices = [...defaults,'uk','uz','de','es','pt','fr','it','pl','ro','tr','ar','fa','hi','ko','ja','zh','tl','sw']

export function guess(text:string) {
  if (/[әғқұһ]/iu.test(text) || /[ңөү]/iu.test(text) && /і/iu.test(text)) return 'kk'
  if (/[ңөү]/iu.test(text)) return 'ky'
  if (/[іїєґ]/iu.test(text)) return 'uk'
  if (/\p{Script=Cyrillic}/u.test(text)) return 'ru'
  if (/\p{Script=Hangul}/u.test(text)) return 'ko'
  if (/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)) return 'ja'
  if (/\p{Script=Han}/u.test(text)) return 'zh'
  if (/\p{Script=Latin}/u.test(text)) return 'en'
  return language
}

const special: Record<string,RegExp> = {kk:/[әғқұһңөүі]/giu, ky:/[ңөү]/giu, uk:/[іїєґ]/giu}

// Известный язык не угадываем. Одно имя с особой буквой ещё не делает русскую песню казахской:
// при равных догадках язык остаётся у текста, где таких букв больше.
export function guessPair(words:string, below:string, top?:string, bottom?:string) {
  const first = top ?? guess(words), second = bottom ?? guess(below)
  if (first !== second) return [first,second]
  const letters = special[first]
  if (letters && !top && !bottom) {
    const share = (text:string) => (text.match(letters)?.length ?? 0) / (text.match(/\p{L}/gu)?.length || 1)
    return share(below) > share(words) ? ['ru',second] : [first,'ru']
  }
  return [first,choices.find(code=>code!==first)!]
}
