import { uiText } from '../../i18n.ts'
import { useLayoutEffect, useRef } from 'react'
import { Music2 } from 'lucide-react'
import { mediaUrl } from '../../media/types'
import type { Hit } from './results'
import { SongText } from '../catalog/SongPreview'

import { Highlight } from '../catalog/Highlight'
export { Highlight }

export function Preview({hit, query}:{hit:Hit; query:string}) {
  const body = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = body.current!
    node.scrollTop = 0
    const match = node.querySelector('mark, [data-match=true]')
    if (match) node.scrollTop = match.getBoundingClientRect().top - node.getBoundingClientRect().top - 40
  }, [hit.id, query])
  const match = hit.kind==='song' ? hit.song.editions?.[hit.edition]?.song ?? hit.song : undefined
  return <section className="find-preview" aria-label={uiText("Предпросмотр")}>
    <h3>{hit.title}</h3>
    <div className="find-body" ref={body}>
      {hit.kind === 'file' ? <>
        {hit.file.kind === 'image' ? <img src={mediaUrl(hit.file)} alt={hit.title}/> :
          hit.file.kind === 'audio' ? <>
            <Music2 size={42} aria-hidden="true"/>
            <audio controls src={mediaUrl(hit.file)} preload="metadata" aria-label={uiText("Прослушать на этом компьютере")}/>
            <small>{uiText("При воспроизведении звук пойдёт на устройство Windows по умолчанию.")}</small>
          </> :
          <video controls playsInline muted preload="metadata" src={mediaUrl(hit.file)}/>}
        <p>{hit.info}</p>
      </> : hit.kind === 'song' && match ? <>
        {hit.sample && <div className="song-found"><Highlight text={hit.sample} query={hit.term || query}/></div>}
        {hit.edition>0 && <small>{uiText("Совпадение в варианте ")}{hit.edition}{uiText(". В план добавится основная версия.")}</small>}
        <SongText song={match.slide_text ? {...match,text:match.slide_text} : match} render={text => <Highlight text={text} query={query}/>}/>
      </> :
        !hit.lines.length ? <p>{hit.kind === 'plan' ? uiText("В плане пока нет материалов.") : uiText("Нет слайдов.")}</p> :
        <ol>{hit.lines.map((line,i) => <li key={i} data-match={i === hit.match}>
          <Highlight text={line || uiText("Без текста")} query={query}/>
        </li>)}</ol>}
    </div>
  </section>
}
