import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { spokenEdition } from '../bible/edition'
import type { State, Verse, VerseNeighbors } from '../protocol'
import { api } from '../transport/http'
import { isPassage } from './PassageStart'
import { namedVerse, onScreen, shortPassage, verseKey } from './namedVerse'
import type { useVoice, VoiceMode } from './useVoice'

const key = 'efir-named-verse'
const rest = 30000

async function opening(verse: Verse): Promise<Verse | undefined> {
  if (!isPassage(verse) || shortPassage(verse)) return verse
  const rows = await api<VerseNeighbors[]>('/api/bible/neighbors?reference=' + encodeURIComponent(verse.reference))
  return rows.find(row => row.current.translation === verse.translation)?.first
}

// Проповедник ясно назвал место — стих выходит на экран. Остальные подсказки ждут оператора.
export function useNamedVerse(voice: ReturnType<typeof useVoice>, mode: VoiceMode, state: State, enabled: boolean,
  show: (verse: Verse) => Promise<boolean>) {
  const [on, turn] = useState(() => localStorage.getItem(key) === 'on')
  const [shown, mark] = useState('')
  const handled = useRef(voice.matches)
  const removed = useRef<{ reference: string; time: number }>(undefined)
  const { overlay } = state.program
  const reference = overlay?.kind === 'scripture' ? verseKey(overlay.reference) : ''
  const last = useRef('')
  const automatic = useRef('')
  // Стих, который оператор только что снял или сменил, повторное упоминание сразу не возвращает.
  useLayoutEffect(() => {
    const byVoice = !!reference && reference === automatic.current
    if (last.current && last.current !== reference && !byVoice)
      removed.current = { reference:last.current, time:performance.now() }
    automatic.current = ''
    last.current = reference
  }, [reference])

  const outputs = [...Object.values(state.outputs), ...(state.stages ?? []).map(stage => stage.output)]
    .filter(output => state.armed && output.enabled !== false)
  const stopped = outputs.some(output => output.black || output.frozen)
  const listening = voice.phase === 'listening' && mode !== 'songs'

  useEffect(() => {
    if (handled.current === voice.matches || (on && !enabled)) return
    handled.current = voice.matches
    if (!on || !listening || stopped) return
    const verse = namedVerse(voice.matches, spokenEdition([voice.translation, overlay?.translation], voice.translations,
      voice.matches[0]?.verses.map(row => row.translation) ?? [], voice.language))
    if (!verse || onScreen(verse, overlay)) return
    const matches = voice.matches
    void opening(verse).then(async first => {
      const recent = removed.current
      if (handled.current !== matches || !first || (recent && recent.reference === first.reference && performance.now() - recent.time < rest)) return
      automatic.current = first.reference
      if (await show(first)) mark(first.reference)
      else automatic.current = ''
    }).catch(() => { /* Подсказка осталась в панели, показать её можно вручную. */ })
  }, [voice.matches, on, enabled, listening, stopped])

  return { on, status:!on ? 'off' as const : listening ? 'listening' as const : 'silent' as const,
    shown:shown && shown === reference ? shown : '',
    set(value: boolean) {
      localStorage.setItem(key, value ? 'on' : 'off')
      handled.current = voice.matches
      turn(value)
    } }
}
export type NamedVerse = ReturnType<typeof useNamedVerse>
