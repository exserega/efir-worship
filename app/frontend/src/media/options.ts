import { uiText } from '../i18n.ts'
import type { MediaAsset, MediaFit } from './types'

export const audioPlayback = { once: uiText("Остановить"), loop: uiText("Зацикливать"), next: uiText("Следующая дорожка") }

export const defaults = {
  audio_playback: 'once' as keyof typeof audioPlayback, sound_effect: false,
  foreground: false, fit: null as MediaFit | null, align: 'center', flip_x: false, flip_y: false,
  rotation: 0, zoom: 1, alpha: 'straight', transition: 'cut', transition_ms: 500,
  playback: 'auto', count: 2, seconds: 10, soft: false, soft_ms: 450, poster_time: null as number | null, end: 'hold',
  duration: 0, start: 0, stop: 0, delay: 0, rate: 1, volume: 100,
  brightness: 100, contrast: 100, saturation: 100,
}
export type Marker = { at:number; label:string; color:'blue'|'gold'|'green'|'red' }
export type Options = typeof defaults & {
  markers?: Marker[]; blur?:number; hue?:number; invert?:boolean; crop?:number[] | null
}
export type Row = { key: string; file?: MediaAsset; name: string }
export type Target = { row: Row; origin: HTMLElement; x: number; y: number }
export type Panel = 'Свойства' | 'Переходы' | 'Воспроизведение' | 'Переименовать' | 'Удалить'
export type Settings = { options: Options; name: string; follow: string }

export const shortScaling = { contain: uiText("Вписать"), cover: uiText("Заполнить"), fill: uiText("Растянуть"), blur: uiText("Масштаб + размытие") }
export const scaling = { contain: uiText("Масштабировать по размеру"), cover: uiText("Масштабировать с заполнением"),
  fill: uiText("Растянуть с заполнением"), blur: uiText("Масштаб + размытие") }
export const alpha = { straight: uiText("Прямой"), premultiplied: uiText("Предумноженный"), opaque: uiText("Игнорировать прозрачность") }
export const transitions = {
  // cut хранится в старых материалах как значение по умолчанию. Мгновенную смену выбирают отдельно.
  cut: uiText("Мягкая смена"), instant: uiText("Без перехода"), fade: uiText("Растворение"), scatter: uiText("Дисперсионное растворение"), blur: uiText("Размытие"),
  wipe: uiText("Шторка"), curtain: uiText("От центра"), iris: uiText("Круг"), diagonal: uiText("По диагонали"),
  push: uiText("Сдвиг вправо"), slide_up: uiText("Сдвиг вверх"), zoom: uiText("Приближение"), blinds: uiText("Жалюзи"),
}
export const transitionGroups = {
  all: { label: uiText('Все'), effects: Object.keys(transitions) as (keyof typeof transitions)[] },
  dissolve: { label: uiText('Растворение'), effects: ['fade', 'scatter', 'blur'] },
  reveal: { label: uiText('Раскрытие'), effects: ['wipe', 'curtain', 'iris', 'diagonal', 'blinds'] },
  motion: { label: uiText('Движение'), effects: ['push', 'slide_up', 'zoom'] },
} satisfies Record<string, { label: string; effects: (keyof typeof transitions)[] }>
export const playback = { once: uiText("Остановить"), loop: uiText("Зацикливать"),
  count: uiText("Повторять указанное количество раз…"), time: uiText("Повторять в течение указанного времени…") }
export const endings = {
  hold: uiText("Оставить последний кадр"), black: uiText("Чёрный кадр"), clear: uiText("Снять медиа"),
  fade_black: uiText("Плавно в чёрный"), fade_clear: uiText("Плавно снять медиа"),
}

export function mode(o: Options, foreground = o.foreground) {
  return o.playback === 'auto' ? foreground ? 'once' : 'loop' : o.playback
}

export function durationOf(file: MediaAsset): Promise<number> {
  if (file.kind !== 'video') return Promise.resolve(0)
  if (file.options?.duration) return Promise.resolve(file.options.duration)
  return new Promise((resolve, reject) => {
    const video = document.createElement('video')
    const fail = () => reject(new Error(uiText("Не удалось прочитать длительность видео. Проверьте файл.")))
    const timer = setTimeout(fail, 8000)
    video.preload = 'metadata'
    video.onerror = () => { clearTimeout(timer); fail() }
    video.onloadedmetadata = () => {
      clearTimeout(timer)
      if (Number.isFinite(video.duration) && video.duration > 0) resolve(video.duration)
      else fail()
    }
    video.src = '/api/media/' + encodeURIComponent(file.id)
  })
}

export function length(o: Options, foreground: boolean, duration: number) {
  const behavior = mode(o, foreground)
  const period = ((o.stop || duration) - o.start) / o.rate
  const total = behavior === 'loop' ? Infinity : behavior === 'time' ? o.seconds :
    period * (behavior === 'count' ? o.count : 1)
  return { period, total }
}
