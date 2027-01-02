import { highlightParts, matchRange, normalized } from './songMatches'

export function Highlight({text, query}:{text:string;query:string}) {
  const range = matchRange(text,query)
  if (!range) {
    const tokens = normalized(query).split(' ')
    if (tokens.length<2) return <>{text}</>
    return <>{highlightParts(text,tokens).map(({text,mark},i)=>
      mark ? <mark key={i}>{text}</mark> : text)}</>
  }
  const [a,b] = range
  return <>{text.slice(0,a)}<mark>{text.slice(a,b)}</mark>{text.slice(b)}</>
}
