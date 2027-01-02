// Латинская i в казахском слове — это «і».
const doubles: Record<string, string> = {
  a:'а', c:'с', e:'е', i:'і', o:'о', p:'р', x:'х', y:'у',
  A:'А', B:'В', C:'С', E:'Е', H:'Н', I:'І', K:'К', M:'М', O:'О', P:'Р', T:'Т', X:'Х', Y:'У',
}
const twins = new Set(Object.values(doubles))
// Буква, которую с латинской не спутать. Строка с ней точно набрана кириллицей.
const own = (text: string) => (text.match(/\p{Script=Cyrillic}/gu) ?? []).some(c => !twins.has(c))

function correctLine(line: string) {
  if (!own(line)) return line
  return line.replace(/[\p{L}\p{M}]+/gu, word => {
    if (!/\p{Script=Cyrillic}/u.test(word)) return word
    const latin = word.match(/\p{Script=Latin}/gu)
    if (!latin?.every(c => doubles[c])) return word
    return word.replace(/[a-z]/gi, c => doubles[c])
  })
}
export const correctLetters = (text: string) => text.split('\n').map(correctLine).join('\n')
