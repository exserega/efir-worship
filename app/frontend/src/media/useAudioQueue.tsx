import { uiText } from '../i18n.ts'
import { useEffect, useRef, useState } from 'react'
import { useAudioClip } from './useAudioClip'
import { usePlayback } from '../settings/usePlayback'
import { mediaUrl, type MediaAsset } from './types'
import { defaults, type Row } from './options'

type Cue = { id: number; asset: MediaAsset; key: string; view: string; rest: Row[]; effect: boolean; removed?: boolean }

export function useAudioQueue() {
  const [track, setTrack] = useState<Cue>()
  const [effects, setEffects] = useState<Cue[]>([])
  const [error, setError] = useState('')
  const serial = useRef(0)
  const [pending, schedule] = useState<Cue>()
  function start(cue:Cue) {
    if (cue.effect) setEffects(current => [...current, cue])
    else setTrack(cue)
  }
  useEffect(() => {
    if (!pending) return
    const timer = setTimeout(() => {
      start(pending)
      schedule(undefined)
    }, (pending.asset.options?.delay ?? 0)*1000)
    return () => clearTimeout(timer)
  }, [pending])

  function play(view: string, rows: Row[]) {
    const [first, ...rest] = rows
    if (!first?.file) return
    const effect = !!first.file.options?.sound_effect
    const cue = { id: ++serial.current, asset: first.file, key: first.key, view, rest: effect ? [] : rest, effect }
    setError('')
    if (first.file.options?.delay) schedule(cue)
    else {
      if (!effect) schedule(undefined)
      start(cue)
    }
  }

  function ended(cue: Cue, failed = false) {
    setEffects(current => current.filter(effect => effect.id !== cue.id))
    if (failed) setError(uiText("Не удалось воспроизвести «") + cue.asset.name + uiText("». Проверьте файл."))
    else if (!cue.effect && cue.asset.options?.audio_playback === 'next') play(cue.view, cue.rest)
  }

  function refresh(view: string, rows: Row[], assets: MediaAsset[]) {
    const files = new Map(assets.map(a => [a.id, a]))
    const keys = new Set(rows.map(row => row.key))
    function update(cue: Cue) {
      // Сохраняем звучащую версию и порядок запуска. Удаление разрывает цепочку.
      const file = files.get(cue.asset.id)
      const removed = Boolean(cue.removed || !file || (cue.view === view && !keys.has(cue.key)))
      const options = file?.options ?? defaults
      const asset = { ...cue.asset, name: file?.name ?? cue.asset.name,
        options: { ...defaults, ...cue.asset.options, volume:options.volume, audio_playback: removed ? defaults.audio_playback : options.audio_playback } }
      const rest = cue.rest.map(row => ({ ...row, file: row.file &&
        (cue.view !== view || keys.has(row.key)) ? files.get(row.file.id) : undefined }))
      return { ...cue, asset, rest, removed }
    }
    setTrack(current => current && update(current))
    setEffects(current => current.map(update))
  }

  return { track, pending, cancelPending:()=>schedule(undefined), play, ended, refresh, error,
    stopEffects: () => { schedule(undefined); setEffects([]) },
    stopEffect: (id:string) => setEffects(old => old.filter(effect => effect.asset.id !== id)),
    effects, players: effects.map(cue => <SoundEffect key={cue.id} cue={cue} ended={ended}/>) }
}

function SoundEffect({ cue, ended }: { cue: Cue; ended: (cue: Cue, failed?: boolean) => void }) {
  const ref = useRef<HTMLAudioElement>(null)
  useAudioClip(ref,cue.asset.options,()=>ended(cue))
  usePlayback(ref, 'music', true, (cue.asset.options?.volume ?? 100) / 100)
  useEffect(() => {
    const audio = ref.current!
    return () => audio.pause()
  }, [])
  return <audio ref={ref} muted autoPlay src={mediaUrl(cue.asset)} className="audio-effect"
    onError={() => ended(cue, true)}/>
}
