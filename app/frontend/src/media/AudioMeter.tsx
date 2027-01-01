import { uiText } from '../i18n.ts'
import { useEffect, useRef } from 'react'
import { musicLevels } from './musicLevels'

export function AudioMeter({ audio, playing }: { audio: HTMLAudioElement | null; playing: boolean }) {
  const meter = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = meter.current
    if (!playing || !audio || !host) return
    const channels = musicLevels(audio)
    if (!channels) return
    const samples = new Float32Array(channels[0].fftSize)
    const id = setInterval(() => {
      channels.forEach((analyser,i) => {
        analyser.getFloatTimeDomainData(samples)
        let peak = 0
        for (const sample of samples) peak = Math.max(peak,Math.abs(sample))
        const db = 20*Math.log10(Math.max(.001,peak))
        host.style.setProperty(i ? '--right':'--left', Math.min(100,Math.max(0,(db+60)*100/60))+'%')
      })
    }, 90)
    return () => {
      clearInterval(id)
      host.style.removeProperty('--left')
      host.style.removeProperty('--right')
    }
  }, [audio,playing])
  return <div className="stereo-meter" ref={meter} role="img" aria-label={uiText("Уровень дорожки аудиотеки")} title={uiText("Аудиотека · уровни левого и правого каналов")}><i/><i/></div>
}
