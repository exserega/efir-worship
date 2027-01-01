import { uiText } from '../../i18n.ts'
import { useEffect, useState, type ReactNode } from 'react'
import type { CatalogSong } from '../../transport/catalog'
import { readSlides } from '../../transport/planSlides'
import type { Slide } from '../../protocol'
import type { CatalogEntry } from '../libraryProtocol'
import { SlideContent } from '../../display/SlideContent'
import { slideRatio } from '../editor/songObjects'
import { standard } from '../editor/songTemplate'
import { layoutEntries } from './layout'
import { songRows } from '../editor/songHeading'
import './song-preview.css'

type Frames = NonNullable<CatalogEntry['frames']>
type Verse = { title:string; lines:string[] }

// У местной песни заголовки уже размечены сервером. Остальные строки
// сохраняем буквально, даже когда в словах встретилось название раздела.
function verses(song:CatalogSong) {
  const result:Verse[] = []
  function begin(title:string) {
    result.push({title, lines:[]})
  }
  function append(text:string) {
    if (!result.length) begin(uiText("Куплет 1"))
    result[result.length-1].lines.push(text)
  }
  if (song.version) {
    for (const row of songRows(song.text,true)) {
      if (row.kind === 'heading') begin(row.name)
      if (row.kind === 'line') append(row.text)
      if (row.kind === 'break' && result.at(-1)?.lines.length) append('')
    }
  } else {
    for (const line of song.text.split(/\r?\n/)) {
      const match = /^\[(.+)\]$/.exec(line.trim())
      if (match) begin(match[1])
      else if (line.trim() || result.length) append(line)
    }
  }
  return result
}

export function SongText({song,render}:{song:CatalogSong;render?:(text:string)=>ReactNode}) {
  const sections = verses(song)
  if (!sections.length) return <p>{song.text || uiText("Текст недоступен")}</p>
  return <div className="song-verses">
    {sections.map(({title,lines},i) => {
      const text = lines.join('\n').trim()
      return <section key={i} className="song-verse">
        <h4>{title}</h4>
        {text && <p>{render ? render(text) : text}</p>}
      </section>
    })}
  </div>
}

function Thumbnails({slides}:{slides:Slide[]}) {
  return <div className="reader-frames">
    {slides.map((frame,i) => <section key={frame.id}>
      <div className="tile-visual" style={{aspectRatio:slideRatio(frame)}}>
        <SlideContent material={frame}/>
      </div>
      <h4><span>{i+1}</span>{frame.section}</h4>
    </section>)}
  </div>
}

// Измеряем весь набор после загрузки шрифта, как при сохранении из каталога.
export function SongFrames({frames,phrasesV1}:{frames:Frames;phrasesV1?:CatalogSong['phrasesV1']}) {
  const [ready,set] = useState<{source:Frames;slides?:Slide[]}>()
  useEffect(() => {
    let active = true
    layoutEntries([{frames,phrasesV1,title:uiText("Песня")}]).then(([entry]) => {
      if (!active) return
      const {style,width,height} = standard(1080,false)
      const slides = entry.slides ?? entry.frames!.map(({section,text,primary},i):Slide => ({
        id:String(i), kind:'song', title:'', reference:'', section, text,
        style:{...style,composition:{width,height,primary:primary!,additional:[]}},
      }))
      set({source:frames,slides})
    }).catch(() => { if (active) set({source:frames}) })
    return () => { active = false }
  },[frames])
  if (ready?.source !== frames) return <p role="status">{uiText("Подготовка слайдов…")}</p>
  if (!ready.slides) return <p role="alert">{uiText("Не удалось разместить текст. Проверьте длину строк.")}</p>
  return <Thumbnails slides={ready.slides}/>
}

function SavedFrames({id}:{id:string}) {
  const [frames,set] = useState<Slide[]>()
  const [failed,fail] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    readSlides(id,controller.signal).then(result => {
      if (!controller.signal.aborted) set(result.slides)
    }).catch(() => { if (!controller.signal.aborted) fail(true) })
    return () => controller.abort()
  }, [id])
  if (failed) return <p role="alert">{uiText("Не удалось загрузить слайды. Откройте предпросмотр ещё раз.")}</p>
  if (!frames) return <p role="status">{uiText("Загрузка слайдов…")}</p>
  return <Thumbnails slides={frames}/>
}

export function SongPreview({song,frames,children}:{
  song:CatalogSong; frames?:Frames; children:ReactNode
}) {
  const [slides,show] = useState(false)
  const saved = song.presentation || (!song.version ? song.id : '')
  const preview = slides && !!(frames || saved)
  return <>
    <div className="reader-switch">
      <button aria-pressed={!preview} onClick={() => show(false)}>{uiText("Текст")}</button>
      <button aria-pressed={preview} disabled={!frames && !saved} onClick={() => show(true)}>
        {uiText("Слайды")}{frames && ' · ' + frames.length}
      </button>
      {children}
      {saved && preview && <small>{uiText("Сохранённая разбивка")}</small>}
    </div>
    <div className="reader-content" key={preview ? 'frames' : 'lyrics'} tabIndex={0}
      aria-label={preview ? uiText("Предпросмотр слайдов") : uiText("Текст песни")} role="region">
      {preview ? frames ? <SongFrames frames={frames} phrasesV1={song.stale_phrases?undefined:song.phrasesV1}/> : <SavedFrames id={saved}/> : <SongText song={song}/>}
    </div>
  </>
}
