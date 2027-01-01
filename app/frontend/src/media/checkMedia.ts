import { uiText } from '../i18n.ts'
export async function checkMedia(file: File) {
  const videoFile = /\.(mp4|webm)$/i.test(file.name)
  if (videoFile) {
    const source = URL.createObjectURL(file)
    const video = document.createElement('video')
    video.preload = 'metadata'
    try {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(() => fail(), 8000)
        const fail = () => {
          clearTimeout(timer)
          reject(new Error(uiText("Ролик не читается. Попробуйте MP4 (H.264) или WebM.")))
        }
        video.onloadeddata = () => {
          if (!video.videoWidth || !video.videoHeight) return fail()
          clearTimeout(timer)
          resolve()
        }
        video.onerror = fail
        video.src = source
      })
    } finally {
      video.onloadeddata = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(source)
    }
    return
  }
  if (!/\.(png|jpe?g|webp)$/i.test(file.name)) {
    throw new Error(uiText("Выберите PNG, JPEG, WebP, MP4 или WebM."))
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new Error(uiText("Изображение не читается."))
  })
  image.close()
}

export const audioFormats = ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus']
export const audioAccept = audioFormats.map(format => '.' + format).join(',')
export const audioTypes = audioFormats.join(', ').toUpperCase()

export async function checkAudio(file: File) {
  if (!audioFormats.some(ext => file.name.toLowerCase().endsWith('.' + ext))) {
    throw new Error(uiText("Выберите аудиофайл в формате ") + audioTypes + '.')
  }
  if (!file.size) throw new Error(uiText("Файл пуст."))
  const source = URL.createObjectURL(file)
  const audio = new Audio()
  audio.preload = 'metadata'
  try {
    await new Promise<void>((resolve, reject) => {
      // Chromium может отложить чтение звука, пока окно свёрнуто.
      let timer = 0
      function schedule() {
        clearTimeout(timer)
        if (!document.hidden) timer = window.setTimeout(() => finish(false), 8000)
      }
      function finish(valid: boolean) {
        document.removeEventListener('visibilitychange', schedule)
        clearTimeout(timer)
        if (valid) resolve()
        else reject(new Error(uiText("Аудиофайл не читается.")))
      }
      document.addEventListener('visibilitychange', schedule)
      schedule()
      audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) && audio.duration > 0)
      audio.onerror = () => finish(false)
      audio.src = source
    })
    return audio.duration
  } finally {
    audio.onloadedmetadata = null
    audio.onerror = null
    audio.removeAttribute('src')
    audio.load()
    URL.revokeObjectURL(source)
  }
}
