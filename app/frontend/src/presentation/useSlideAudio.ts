import { uiText } from '../i18n.ts'
import { useEffect } from 'react'
import type { State } from '../protocol'
import { library, trackRows } from '../media/AudioDock'
import type { useAudioQueue } from '../media/useAudioQueue'

// Слушатели и вторые пульты получают тот же снимок, но не должны дублировать звук.
export const operatorId = crypto.randomUUID()

export function useSlideAudio(event: State['slide_audio'], queue: ReturnType<typeof useAudioQueue>,
  transport: (kind:'audio') => void, notice: (s:string) => void, stop: () => void) {
  useEffect(() => {
    if (!event || event.owner !== operatorId) return
    if (event.source === 'stop') { stop(); return }
    const controller = new AbortController()
    library(controller.signal).then(([assets,groups]) => {
      if (controller.signal.aborted) return
      const group = groups.find(g => 'audio/' + g.id === event.source)
      const rows = group ? trackRows(assets,group) : trackRows(assets.filter(a => a.id === event.source))
      if (!rows[0]?.file) { notice(uiText("Аудио слайда недоступно. Проверьте действия слайда.")); return }
      queue.play(group ? event.source : 'audio',rows)
      if (!rows[0].file.options?.sound_effect) transport('audio')
    }).catch(e => { if (!controller.signal.aborted) notice(e.message) })
    return () => controller.abort()
  }, [event?.take])
}
