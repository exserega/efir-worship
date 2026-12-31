// В кириллице этих встроенных шрифтов нет казахских букв. Браузер берёт их из другого шрифта.
const without = new Set(['Amatic SC', 'Marck Script', 'Playfair Display', 'Rubik Mono One', 'Russo One', 'Zen Kaku Gothic New'])
const letters = /[әғқңөұүһ]/i

export const lacksKazakh = (font: string) => without.has(font)
export const hasKazakh = (text: string) => letters.test(text)
