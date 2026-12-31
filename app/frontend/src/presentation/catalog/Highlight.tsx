import { matchRange, normalized } from './songMatches'

export function Highlight({text, query}:{text:string;query:string}) {
  const range = matchRange(text,query)
  if (!range) {
    const tokens = normalized(query).split(' ')
    if (tokens.length<2) return <>{text}</>
    return <>{text.split(/([\p{L}\p{N}][\p{L}\p{N}\p{M}]*)/gu).map((part,i)=>
      i%2 && tokens.includes(normalized(part)) ? <mark key={i}>{part}</mark> : part)}</>
  }
  const [a,b] = range
  return <>{text.slice(0,a)}<mark>{text.slice(a,b)}</mark>{text.slice(b)}</>
}
