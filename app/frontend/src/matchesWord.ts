export function matchesWord(value:string, term:string) {
  return term.length <= 3 ? value === term : value.startsWith(term)
}
