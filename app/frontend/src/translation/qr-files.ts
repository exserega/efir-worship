import { uiText } from '../i18n.ts'
import { block } from '../stage/layout'
import { checkMedia } from '../media/checkMedia'
import { mediaUrl } from '../media/types'
import { importPropMedia } from '../props/PropMedia'
import { qrCollection } from '../props/types'
import type { Prop, QrDesign } from '../props/types'
import Decoder from './qr-decode.worker?worker'

export type QrSlide = Prop & {qr: QrDesign}
export type Draft = {item: QrSlide; previous?: QrSlide; verify?: boolean}

export function newSlide(url: string, name: string): QrSlide {
  return {
    id:crypto.randomUUID(), name, targets:['audience'], collections:[qrCollection],
    transition:'cut', duration_ms:300, seconds:0, blocks:[],
    qr:{ mode:'plain', url, position:95, vertical:50, size:68, darkness:30, caption:uiText("Перевод на телефоне") },
  }
}

// Ссылку из картинки сравниваем локально. Не открываем её и не сохраняем в журнале.
export function permanentUrl(raw: string) {
  try {
    const url = new URL(raw)
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || /[?#\\]/.test(raw)) return ''
    const normalized = url.href.endsWith('/') ? url.href : url.href + '/'
    return normalized.length <= 512 ? normalized : ''
  } catch { return '' }
}

async function readCode(image: ImageBitmap) {
  const scale = Math.min(1, 2200 / Math.max(image.width, image.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const context = canvas.getContext('2d')!
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height)
  const worker = new Decoder()
  try {
    return await new Promise<string | null>((resolve, reject) => {
      const timer = setTimeout(() => resolve(null), 6000)
      worker.onmessage = event => { clearTimeout(timer); resolve(event.data) }
      worker.onerror = () => { clearTimeout(timer); reject(new Error(uiText("Не удалось проверить QR на этом ПК."))) }
      worker.postMessage(pixels, [pixels.data.buffer])
    })
  } finally { worker.terminate() }
}

export async function scan(blob: Blob) {
  const image = await createImageBitmap(blob).catch(() => { throw new Error(uiText("Изображение не читается.")) })
  try { return await readCode(image) }
  finally { image.close() }
}

export async function addPicture(file: File, choice: 'ready' | 'photo' | 'auto', draft: Draft, url: string) {
  if (!/\.(png|jpe?g|webp)$/i.test(file.name)) throw new Error(uiText("Выберите PNG, JPEG или WebP."))
  await checkMedia(file)
  const code = await scan(file)
  const mode = choice === 'auto' ? (code === null ? 'photo' : 'ready') : choice
  if (mode === 'photo' && code !== null) {
    throw new Error(uiText("На фото уже есть QR. Выберите «Загрузить готовый слайд» или другой фон."))
  }
  const found = code === null ? '' : permanentUrl(code)
  if (code !== null && (!found || (url && found !== url))) {
    throw new Error(uiText("QR ведёт на другой адрес. Загрузите слайд с постоянной ссылкой перевода или чистый фон."))
  }
  const asset = await importPropMedia(file)
  const {item} = draft
  const slide: QrSlide = {
    ...item, qr:{...item.qr, mode, url:url || found},
    blocks:[{...block('text',0,{x:0,y:0,width:1920,height:1080}), source:'image',
      text:'', asset_id:asset.id, opacity:100, fit:mode === 'photo' ? 'cover' : 'contain'}],
  }
  return {...draft, item:slide, verify:mode === 'ready' && (code === null || !url)}
}

export function hasPicture(slide: QrSlide, onError: () => void) {
  const id = slide.blocks[0]?.asset_id
  if (!id) return
  const probe = new Image()
  probe.onerror = onError
  probe.src = mediaUrl({id})
  return () => { probe.onerror = null }
}
