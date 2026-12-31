import { useCallback, useLayoutEffect, useState, type RefObject } from 'react'
import { Headphones, Square } from 'lucide-react'
import { useRoute } from '../settings/audioRoutes'
import { useDevices } from '../settings/devices'
import { usePlayback } from '../settings/usePlayback'

export function usePreviewOutput(ref: RefObject<HTMLAudioElement | null>, volume: number,
  leaving: boolean, stopMusic?: () => void) {
  const music = useRoute('music')
  const devices = useDevices()
  const [choice, setChoice] = useState('music')
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  const shared = choice === 'music'
  const group = music.id ? devices.outputs.find(d => d.deviceId === music.id)?.groupId : devices.defaultOutputGroup
  const outputs = devices.outputs.filter(d => d.deviceId !== 'communications' &&
    d.deviceId !== music.id && (!group || d.groupId !== group))
  const unverified = !shared && !music.id && !group
  const missing = !shared && !outputs.some(d => d.deviceId === choice)

  const failed = useCallback(() => {
    ref.current?.pause()
    setConfirm(false)
    setError('Выход недоступен. Проверьте устройство и выберите выход заново.')
  }, [ref])

  useLayoutEffect(() => {
    ref.current?.pause()
    setConfirm(false)
    if (missing) failed()
  }, [choice, music.id, music.routing, missing, leaving, ref, failed])

  const gain = Number.isFinite(volume) ? Math.min(1, Math.max(0, volume / 100)) : 0
  usePlayback(ref, 'music', !missing && !leaving && !error, gain, { device: shared ? '' : choice, failed })

  function play() {
    setConfirm(false)
    if (missing || error || leaving || !ref.current) return
    void ref.current.play().catch(err => { if (err.name !== 'AbortError') failed() })
  }

  function toggle() {
    if (missing || error || leaving) return
    if (!ref.current?.paused) ref.current?.pause()
    else if (shared || unverified) setConfirm(true)
    else play()
  }

  const controls = <div className="listen-output">
    <div className="listen-line">
      <Headphones aria-hidden="true" size={16}/>
      <select aria-label="Выход прослушивания" value={choice} disabled={leaving}
        onChange={e => { setError(''); setChoice(e.target.value) }}>
        <option value="music">Музыка · общий выход</option>
        {missing && <option value={choice} disabled>Выход недоступен</option>}
        {outputs.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}
      </select>
      {stopMusic && <button type="button" className="button" onClick={() => {
        ref.current?.pause()
        setConfirm(false)
        stopMusic()
      }}><Square size={12} fill="currentColor"/>Стоп музыки</button>}
    </div>
    {error ? <p role="alert">{error} {!missing && <button type="button" className="button"
      onClick={() => { setError(''); void devices.refresh() }}>Повторить</button>}</p> : confirm ? <div className="listen-confirm" role="alert">
      <span>{unverified ? 'Устройство может совпадать с общим выходом «Музыка».' :
        'Запись будет слышна на выходе «Музыка»' + (stopMusic ? ' поверх текущего звука.' : '.')}</span>
      <button type="button" className="button" onClick={play}>
        {unverified ? 'Включить на этом устройстве' : 'Включить на общем выходе'}
      </button>
      <button type="button" className="button" autoFocus onClick={() => setConfirm(false)}>Отмена</button>
    </div> : shared && music.muted && <p>Звук выхода «Музыка» выключен.</p>}
  </div>
  return { toggle, controls, blocked: missing || !!error || leaving }
}
