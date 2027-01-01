import { uiText } from '../i18n.ts'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { followTarget, newWords, restart, type FollowMemory } from './songFollow'
import { operatorId } from './useSlideAudio'
import type { SongDesk } from './songDesk'
import type { SongGuide } from './useSongGuide'

const key = 'efir-song-follow'
export type FollowState = 'off' | 'silent' | 'waiting' | 'following' | 'paused'

// Песня идёт за голосом, пока оператор сам не сменил слайд в этой же песне.
export function useSongFollow(desk: SongDesk, guide: SongGuide) {
  const [on, turn] = useState(() => localStorage.getItem(key) === 'on')
  const [paused, pause] = useState(false)
  const memory = useRef<FollowMemory>({ heard:'', time:0 })
  const sent = useRef<string>(undefined)
  const { state, connected, enabled, drafting, command, onFollow } = desk
  const { program, library } = state
  const { live, heard } = guide

  const place = program.base_id ? [state.epoch, program.base_item_id ?? program.base_presentation_id].join('/') : ''
  const last = useRef({ place:'', id:'' })
  const heardNow = useRef('')
  heardNow.current = heard
  useLayoutEffect(() => {
    const id = program.base_id
    if (!id) return
    const previous = last.current
    last.current = { place, id }
    if (previous.id === id && previous.place === place) return
    const automatic = sent.current === id
    sent.current = undefined
    if (previous.place !== place) pause(false)
    else if (!automatic) pause(true)
    if (!automatic) memory.current = { heard:heardNow.current, time:performance.now() }
  }, [place, program.base_id])

  // Тишина оборвала фразу. Те же слова после неё спеты снова, а не распознаны повторно.
  useLayoutEffect(() => {
    const { heard:before, time } = memory.current
    const again = newWords(heard, before) === undefined && performance.now() - time > restart
    if (!heard || again) memory.current = { heard:'', time }
  }, [heard])

  const outputs = [...Object.values(state.outputs), ...(state.stages ?? []).map(stage => stage.output)]
    .filter(output => state.armed && output.enabled !== false)
  const stopped = outputs.some(output => output.black || output.frozen)
  const open = !!program.base_id && program.base_presentation_id === library?.presentation_id &&
    (!library?.item_id || !program.base_item_id || program.base_item_id === library.item_id) &&
    state.plan.find(slide => slide.id === program.base_id)?.kind === 'song'
  const listening = guide.voice.phase === 'listening' && guide.mode !== 'scripture'
  const obstacle = program.overlay ? uiText("ждёт, пока на экране стих") : !open ? uiText("ждёт песню на экране")
    : stopped ? uiText("ждёт, экран удержан или затемнён") : state.advance_ms ? uiText("ждёт, идёт автопереход")
    : drafting ? uiText("ждёт, открыта подготовка") : ''
  const status: FollowState = !on ? 'off' : !listening ? 'silent' : paused && open ? 'paused' : connected && !obstacle ? 'following' : 'waiting'

  useEffect(() => {
    if (status !== 'following' || !enabled || guide.quiet || !live || !program.base_id) return
    if (performance.now() - live.time > 4000) return
    const target = followTarget(state.plan, program.base_id, live, memory.current)
    if (!target) return
    const before = memory.current
    memory.current = { heard:live.heard, time:live.time }
    sent.current = target
    void command({ action:'publish', targets:'program', slide_id:target, owner:operatorId,
      item_id:library?.item_id ?? undefined }, (_, next) => onFollow(next)).then(done => {
      if (done) return
      sent.current = undefined
      memory.current = before
    })
  }, [live, status, enabled, guide.quiet, program.base_id])

  function set(value: boolean) {
    localStorage.setItem(key, value ? 'on' : 'off')
    memory.current = { heard, time:performance.now() }
    pause(false)
    turn(value)
  }
  const note = status === 'silent' ? uiText("микрофон выключен") : status === 'paused' ? uiText("ведёте сами")
    : status === 'following' ? uiText("слушаю") : connected ? obstacle : uiText("нет связи")
  return { on, set, status, note, resume:() => set(true), stop:() => pause(true) }
}
export type SongFollow = ReturnType<typeof useSongFollow>
