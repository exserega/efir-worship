import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { pageSongIndex, songPageKey } from './pageSongIndex'
import { hold, recommend, type Suggestion } from './songRecommendation'
import type { Lyrics, useVoice, VoiceMode } from '../scripture/useVoice'
import { searchSongs, type SongResults } from '../transport/songs'
import type { SongDesk, SongHint } from './songDesk'

type Voice = ReturnType<typeof useVoice>
export type SongGuide = ReturnType<typeof useSongGuide>
const bannerLifetime = 30000
const silence = 7000
const approximateLifetime = 2500

export function initialMode(): VoiceMode {
  const mode = localStorage.getItem('efir-voice-mode')
  return mode === 'songs' || mode === 'scripture' ? mode : 'auto'
}

function useSignal(voice: Voice) {
  const [quiet, setQuiet] = useState(false)
  const silent = voice.phase === 'listening' && (voice.level == null || voice.level <= -47)
  useEffect(() => {
    setQuiet(false)
    if (!silent) return
    const timer = setTimeout(() => setQuiet(true), 4500)
    return () => clearTimeout(timer)
  }, [silent])
  return silent && quiet
}

// Припев может встречаться несколько раз. Название песни при этом уже известно.
function identify(data: SongResults, current?: string | null) {
  const best = data.hits[0]
  if (!best || data.tied > data.hits.length || best.exact_words < (best.presentation_id === current ? 3 : 4)) return
  if (data.hits.slice(0, data.tied).every(hit => hit.presentation_id === best.presentation_id)) return best
}

function useTracking(desk: SongDesk, quiet: boolean, lyrics?: Lyrics) {
  const [suggestion, update] = useState<Suggestion>()
  const priorMatch = useRef<Suggestion | undefined>(undefined)
  useLayoutEffect(() => { priorMatch.current = suggestion }, [suggestion])
  const [failed, fail] = useState(false)
  const history = useRef({ tail:'', time:0, context:'', previous:'' })
  const current = desk.state.library?.presentation_id
  const { plan, title } = desk.state
  const page = useMemo(() => current ? pageSongIndex(plan, current, title) : undefined, [plan, current, title])
  // Показ слайда и команды звука изменяют ревизию, но не текст песни.
  const { epoch, library } = desk.state
  const version = useMemo(() => JSON.stringify([epoch, library?.plan_id, library?.item_id,
    current, title, songPageKey(plan)]), [epoch, library, current, title, plan])
  const [heard, hear] = useState('')
  const disconnected = useRef(0)

  // Таймеры управляют только активной меткой и верхней плашкой.
  // Кнопки в панели остаются на месте до следующего распознанного фрагмента.
  const matchedAt = suggestion?.time
  const approximate = suggestion?.approximate
  useEffect(() => {
    if (matchedAt === undefined) return
    const age = performance.now() - matchedAt
    const pause = setTimeout(() => {
      update(old => old?.time === matchedAt ? hold(old) : old)
    }, Math.max(0, (approximate ? approximateLifetime : silence) - age))
    const expire = setTimeout(() => {
      update(old => old?.time === matchedAt ? { ...old, held:true, bannerExpired:true } : old)
    }, Math.max(0, bannerLifetime - age))
    return () => { clearTimeout(pause); clearTimeout(expire) }
  }, [matchedAt, approximate])

  useLayoutEffect(() => {
    if (!desk.connected) disconnected.current = performance.now()
    if (!lyrics || !desk.connected || lyrics.time <= disconnected.current) {
      history.current = { tail:'', time:0, context:'', previous:'' }
      update(undefined)
      hear('')
      fail(false)
      return
    }
    update(old => old?.version === version ? old : undefined)
    const memory = history.current
    if (quiet) {
      memory.tail = ''
      hear('')
      update(hold)
    }
    const elapsed = performance.now() - lyrics.time
    if (elapsed >= bannerLifetime) return
    if (memory.context !== lyrics.context || lyrics.time - memory.time >= silence) {
      memory.tail = ''
      memory.context = lyrics.context
    }
    if (lyrics.time !== memory.time) {
      memory.time = lyrics.time
      memory.previous = memory.tail
      if (lyrics.final) memory.tail = (memory.tail + ' ' + lyrics.text).trim().slice(-200)
    }
    const text = (memory.previous + ' ' + lyrics.text).trim().slice(-400)
    if (!quiet && elapsed < silence) hear(text)
    const wordCount = text.match(/\p{L}+/gu)?.length ?? 0
    // Сохранённая строка доступна оператору и после длинной паузы,
    // но не служит бесконечной опорой для распознавания одного слова.
    const last = priorMatch.current
    const context = last && last.version === version && last.song?.presentation_id === current &&
      last.time < lyrics.time && lyrics.time - last.time < bannerLifetime ? last.hit?.slide_id : undefined
    const local = !quiet && elapsed < silence ? page?.(text, desk.anchor, context) : undefined
    const first = local?.hits[0]
    if (local && first) {
      const approximate = local.approximate
      if (!approximate || elapsed < approximateLifetime) {
        update(old => recommend(old, { data:local, song:first, hit:local.tied === 1 ? first : undefined,
          heard:text, version, time:lyrics.time, held:false, local:true, approximate, reason:local.reason }))
      }
    } else if (!quiet && elapsed < silence) {
      update(old => old?.local && !text.startsWith(old.heard) ? hold(old) : old)
    }
    const controller = new AbortController()
    const timer = setTimeout(() => hear(''), Math.max(0, silence - elapsed))
    // Каталог начинает поиск с трёх слов. Пару уже проверили в открытой сетке.
    if (wordCount < 3) {
      fail(false)
      return () => clearTimeout(timer)
    }
    searchSongs(text, desk.anchor, controller.signal, true).then(data => {
      const age = performance.now() - lyrics.time
      if (controller.signal.aborted || age >= bannerLifetime) return
      fail(false)
      const best = data.hits[0]
      const song = identify(data, current)
      // При равной фразе открытая страница важнее. Более длинное совпадение
      // из библиотеки может уточнить место или назвать другую песню.
      if (local && first) {
        if (!song || song.exact_words <= first.exact_words) return
        if (song.presentation_id === current && first.exact_words >= 2 &&
            !local.hits.some(hit => hit.slide_id === song.slide_id)) return
      }
      update(old => {
        const previous = old?.version === version ? old : undefined
        if (!best || best.exact_words < 3) {
          return lyrics.final ? hold(previous) : previous
        }
        const repeated = previous?.time !== lyrics.time && previous?.data.hits[0]?.slide_id === best.slide_id &&
          previous.data.hits[0].presentation_id === best.presentation_id
        const opened = old?.time === lyrics.time && old.song?.presentation_id === current &&
          old.song?.slide_id === best.slide_id && desk.anchor === best.slide_id
        const stable = lyrics.final || repeated || opened || best.exact_words >= 6 ||
          (previous?.hit?.presentation_id === best.presentation_id && previous.hit.slide_id === best.slide_id)
        const hit = song && data.tied === 1 && stable ? song : undefined
        return recommend(previous, { data, song, hit, heard:text, version, time:lyrics.time,
          held:quiet || age >= silence || (previous?.time === lyrics.time && previous.held) })
      })
    }).catch(() => {
      if (!controller.signal.aborted) {
        update(old => old?.local ? old : hold(old))
        fail(true)
      }
    })
    return () => { clearTimeout(timer); controller.abort() }
  }, [lyrics, desk.connected, version, desk.anchor, current, quiet, page])
  const live = lyrics && desk.connected && suggestion?.version === version ? suggestion : undefined
  return { live, failed, heard }
}

export function useSongGuide(desk: SongDesk, voice: Voice, mode: VoiceMode, change: (mode: VoiceMode) => void) {
  const quiet = useSignal(voice)
  const tracking = useTracking(desk, quiet, mode === 'scripture' ? undefined : voice.lyrics)
  const [mark, highlight] = useState(localStorage.getItem('efir-song-mark') !== 'off')
  const [transcript, display] = useState(localStorage.getItem('efir-song-text') !== 'off')
  const { live } = tracking
  const other = live?.song && live.song.presentation_id !== desk.state.library?.presentation_id
  const hint = other ? (live.bannerExpired ? undefined : live.song) : mark && live && !live.held && !quiet
    ? live.data.tied > 1 ? live.song : live.hit : undefined
  const lastHint = useRef<SongHint | undefined>(undefined)
  useLayoutEffect(() => {
    const matches = live?.data.hits.slice(0, live.data.tied)
    const next = hint && live && matches ? { ...hint, held:live.held, approximate:live.approximate,
      positions:matches.map(hit => hit.number), slideIds:matches.map(hit => hit.slide_id) } : undefined
    if (JSON.stringify(lastHint.current) === JSON.stringify(next)) return
    lastHint.current = next
    desk.onHint(next)
  }, [hint, live, desk.onHint])
  const status = voice.error || tracking.failed ? 'error'
    : mode === 'scripture' ? 'idle' : quiet ? 'silent' : live?.song && !live.held && !live.approximate ? 'found' : voice.phase
  return { ...tracking, status, mode, mark, transcript, voice, quiet,
    setMode(value: VoiceMode) { localStorage.setItem('efir-voice-mode', value); change(value) },
    setMark(value: boolean) { localStorage.setItem('efir-song-mark', value ? 'on' : 'off'); highlight(value) },
    setTranscript(value: boolean) { localStorage.setItem('efir-song-text', value ? 'on' : 'off'); display(value) },
  } as const
}
