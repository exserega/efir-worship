import { language, uiText } from '../i18n.ts'
import { useSyncExternalStore } from 'react'
import { api, json } from './http'

export type Kind = 'windows' | 'phone' | 'ndi' | 'web'
export type Source = { id: string; name: string; kind: Kind; address: string; ip: string }
type Status = { status: string; connecting?: boolean; failed?: boolean; pending?: boolean; url?: string; certificate?: string
  offer?: string; transport?: 'WebRTC' | 'HTTPS' }
type Connection = { socket: WebSocket; camera?: MediaStream; peer?: RTCPeerConnection; stop?: () => void }

const key = 'efir.video-inputs.v1'
const connections = new Map<string, Connection>()
const phases = new Map<string, Status>()
const listeners = new Set<() => void>()
let generation = 0

function read(): Source[] {
  try {
    const items = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(items) ? items.filter(item => item?.id && item?.name) : []
  } catch { return [] }
}

let sources = read()
function notify() {
  generation++
  listeners.forEach(fn => fn())
}
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export function useInputs() {
  useSyncExternalStore(subscribe, () => generation)
  return { sources, phases, connections }
}

export function storeInput(source: Source, remove = false) {
  const next = sources.filter(item => item.id !== source.id)
  if (!remove) next.push(source)
  localStorage.setItem(key, JSON.stringify(next))
  sources = next
  notify()
}

export const networkCards = () => api<string[]>('/api/inputs/interfaces')
export const findNdi = (ip: string) => api<string[]>('/api/inputs/ndi?ip=' + encodeURIComponent(ip), json({}))
const endpoint = (path: string) => (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + path

export function disconnect(id: string, failure?: string) {
  const active = connections.get(id)
  connections.delete(id)
  active?.peer?.close()
  active?.stop?.()
  active?.camera?.getTracks().forEach(track => track.stop())
  active?.socket.close()
  if (failure) phases.set(id, { status: failure, failed: true })
  else phases.delete(id)
  notify()
}

export function approve(id: string) {
  const socket = connections.get(id)?.socket
  if (socket?.readyState === WebSocket.OPEN) socket.send('approve')
}

async function streamCamera(item: Source, session: Connection) {
  const camera = await navigator.mediaDevices.getUserMedia({
    video: { deviceId: item.address ? {exact:item.address} : undefined, width:{ideal:1280}, height:{ideal:720} },
    audio: false,
  })
  await streamVideo(item, session, camera)
}

async function streamVideo(item: Source, session: Connection, camera: MediaStream) {
  const active = () => connections.get(item.id) === session && (item.kind === 'windows' || !!session.peer)
  if (!active()) { camera.getTracks().forEach(track => track.stop()); return }
  session.camera = camera
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.srcObject = camera
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  let handle = 0
  session.stop = () => {
    clearTimeout(handle)
    video.pause()
    video.srcObject = null
  }
  camera.getVideoTracks()[0].onended = () => {
    if (active() && item.kind === 'windows') disconnect(item.id, uiText("Камера отключена. Подключите её снова."))
  }
  await video.play()
  function frame() {
    if (!active()) return
    const { socket } = session
    handle = window.setTimeout(frame, 65)
    if (video.readyState < 2 || socket.bufferedAmount > 250000) return
    const scale = Math.min(1, 1280 / Math.max(video.videoWidth, video.videoHeight))
    const w = Math.round(video.videoWidth * scale), h = Math.round(video.videoHeight * scale)
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    ctx.drawImage(video, 0, 0, w, h)
    canvas.toBlob(blob => {
      if (blob && active() && socket.readyState === WebSocket.OPEN) socket.send(blob)
    }, 'image/jpeg', .8)
  }
  frame()
}

async function answerPhone(item: Source, session: Connection, offer: string) {
  const reply = (sdp: string) => {
    if (session.socket.readyState === WebSocket.OPEN) session.socket.send('answer:' + sdp)
  }
  try {
    const pc = session.peer = new RTCPeerConnection({ iceServers: [] })
    pc.ontrack = ({ track }) => {
      if (track.kind !== 'video' || pc !== session.peer) return
      void streamVideo(item, session, new MediaStream([track])).catch(() => pc.close())
    }
    await pc.setRemoteDescription({ type: 'offer', sdp: offer })
    await pc.setLocalDescription(await pc.createAnswer())
    if (pc.iceGatheringState !== 'complete') await new Promise<void>(resolve => {
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') resolve() }
      setTimeout(resolve, 2500)
    })
    if (session.peer === pc) reply(pc.localDescription?.sdp ?? '')
  } catch { reply('') }
}

export function connect(item: Source) {
  if (connections.has(item.id)) return
  const socket = new WebSocket(endpoint('/ws/inputs/send/' + item.id))
  const session: Connection = { socket }
  const current = () => connections.get(item.id) === session
  connections.set(item.id, session)
  phases.set(item.id, { status: uiText("Подключение…"), connecting: true })
  notify()
  socket.onopen = () => {
    if (!current()) return
    socket.send(JSON.stringify({ kind:item.kind, ip:item.ip, address:item.address, language }))
    if (item.kind === 'windows') void streamCamera(item, session).catch(() => {
      if (current()) disconnect(item.id, uiText("Камера недоступна. Проверьте разрешение Windows и выбор устройства."))
    })
  }
  socket.onmessage = event => {
    if (!current()) return
    const next: Status = JSON.parse(event.data)
    next.status = uiText(next.status)
    if (next.failed) { disconnect(item.id, next.status); return }
    if (next.offer) void answerPhone(item, session, next.offer)
    if (next.transport === 'HTTPS' && session.peer) {
      session.peer.close()
      session.peer = undefined
      session.stop?.()
      session.camera?.getTracks().forEach(track => track.stop())
    }
    phases.set(item.id, next)
    notify()
  }
  socket.onclose = () => { if (current()) disconnect(item.id, uiText("Связь прервана. Повторите подключение.")) }
}

export function watchInput(id: string, draw: (frame: ImageBitmap | null) => void) {
  let stopped = false
  let socket: WebSocket
  let retry: number
  function open() {
    const ws = new WebSocket(endpoint('/ws/inputs/view/' + id))
    socket = ws
    ws.onmessage = async event => {
      const frame = typeof event.data === 'string' ? null : await createImageBitmap(event.data).catch(() => null)
      if (!stopped && ws.readyState === WebSocket.OPEN) {
        draw(frame)
        ws.send('next')
      }
      frame?.close()
    }
    ws.onclose = () => {
      if (stopped) return
      draw(null)
      retry = window.setTimeout(open, 1200)
    }
  }
  open()
  return () => { stopped = true; clearTimeout(retry); socket.close() }
}

window.addEventListener('pagehide', () => { for (const id of connections.keys()) disconnect(id) })
