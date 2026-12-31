import { useRef } from 'react'
import { Eye, Film, Image, Layers, Music2, Pause, Play, Square, X } from 'lucide-react'
import { MediaPoster } from '../media/MediaPoster'
import { mediaUrl } from '../media/types'
import { usePlanDuration } from './planDuration'
import { usePlanPlayback } from './PlanPlayback'
import type { PlanExtra } from './libraryProtocol'
import './plan-media.css'

export function PlanMedia({extra, itemId}: {extra: PlanExtra; itemId: string}) {
  const player = usePlanPlayback()
  const preview = useRef<HTMLDialogElement>(null)
  const file = extra.asset
  const duration = usePlanDuration(extra)
  if (!file) return <p className="plan-media muted">Файл недоступен · {extra.title}</p>
  const audio = file.kind === 'audio'
  const video = file.kind === 'video'
  const background = extra.kind === 'background'
  const effect = file.options?.sound_effect
  const {cue, queue, musicState, enabled} = player
  const current = audio
    ? effect ? queue.effects.some(e => e.asset.id === file.id)
      : queue.track?.asset.id === file.id && musicState !== 'stopped'
    : cue?.asset.id === file.id
  const paused = audio ? musicState === 'paused' : cue?.paused_ms != null
  const finished = !audio && cue?.finished
  const status = current ? finished ? 'Завершено' : paused && !effect ? 'Пауза' : audio ? musicState === 'starting' && !effect ? 'Запуск…' : 'Играет' :
    cue?.clip ? 'В программе' : 'На фоне' : ''
  const Label = audio ? Music2 : video ? Film : Image
  const type = audio ? effect ? 'Эффект' : 'Аудио' : video ? 'Видео' : 'Фото'
  const canOperate = enabled || audio
  return <div className="plan-media" data-media-kind={extra.kind}>
    {audio ? <div className="plan-cover"><Music2 size={28}/></div> :
      <button className="plan-cover" title="Просмотр без показа" aria-label={'Просмотр · ' + extra.title}
        onClick={() => preview.current?.showModal()}>
        <MediaPoster file={file}/><Eye size={17}/>
      </button>}
    <div className="plan-media-main">
      <strong className="plan-media-title" title={extra.title}>{extra.title}</strong>
      <div className="plan-media-info">
        <Label size={15}/>{type}
        {!!duration && (video || audio) && <span>{duration}</span>}
        {!current && background && <span>{video ? 'Фон без звука' : 'Фон'}</span>}
        {video && !background && !current && <span>Передний план</span>}
        {!!status && <strong>{status}</strong>}
      </div>
      <div className="plan-media-buttons">
        {(!current || finished) && <button disabled={!enabled} className="button"
          onClick={() => player.start(itemId,file,background)}>
          {background ? <Layers size={14}/> : <Play size={14}/>}
          {background ? 'Установить фон' : audio ? 'Воспроизвести' : video ? 'Запустить ролик' : 'Показать'}
        </button>}
        {current && (video || audio && !effect) && !finished &&
          <button className="button" disabled={!canOperate}
            onClick={() => player.control(file,paused ? 'resume' : 'pause')}>
            {paused ? <Play size={14}/> : <Pause size={14}/>}{paused ? 'Продолжить' : 'Пауза'}
          </button>}
        {current && <button className="button" disabled={!canOperate} onClick={() => player.control(file,'stop')}>
          <Square size={13}/>{audio || video ? 'Остановить' : 'Снять'}
        </button>}
        {!audio && <button className="button" disabled={!enabled}
          onClick={() => player.start(itemId,file,current ? !!cue?.clip : !background)}>
            {(current ? !cue?.clip : background) ? video ? 'Запустить ролик' : 'Показать' : 'Как фон'}
          </button>}
      </div>
    </div>
    {!audio && <dialog ref={preview} className="plan-preview" aria-label="Предпросмотр без показа"
      onClose={e => e.currentTarget.querySelector('video')?.pause()} onKeyDown={e => e.stopPropagation()}>
      <header>Предпросмотр без показа
        <button className="icon-button" aria-label="Закрыть просмотр" onClick={() => preview.current?.close()}><X size={18}/></button>
      </header>
      {video ? <video muted controls preload="none" src={mediaUrl(file)}/> : <img alt={file.name} loading="lazy" src={mediaUrl(file)}/>}
    </dialog>}
  </div>
}
