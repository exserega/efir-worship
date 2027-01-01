import { uiText } from '../i18n.ts'
const monoAudio = { channelCount: 1 };
const danteAudio = {
  ...monoAudio,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

function isDanteVia(input?: { label: string }) {
  return /Dante Via/i.test(input?.label ?? "");
}

export async function openVoiceInput(mediaDevices: MediaDevices, selected = '', side = 'mix') {
  if (selected || side !== 'mix') {
    const device = selected ? { deviceId: { exact: selected } } : {}
    return mediaDevices.getUserMedia({ audio: {
      ...danteAudio, ...device, channelCount: side === 'mix' ? 1 : { exact: 2 },
    } })
  }
  const devices = await mediaDevices.enumerateDevices().catch(() => []);
  const defaultInput = devices.find((device) => device.kind === "audioinput");
  if (isDanteVia(defaultInput)) {
    return mediaDevices.getUserMedia({ audio: danteAudio });
  }

  const stream = await mediaDevices.getUserMedia({ audio: monoAudio });
  const [track] = stream.getAudioTracks();
  if (!isDanteVia(track)) {
    return stream;
  }

  // Browsers can hide device labels until the first successful capture.
  const { deviceId } = track.getSettings();
  stream.getTracks().forEach((activeTrack) => activeTrack.stop());
  const audio = deviceId
    ? { ...danteAudio, deviceId: { exact: deviceId } }
    : danteAudio;
  return mediaDevices.getUserMedia({ audio });
}

export function microphoneSource(audio: AudioContext, mic: MediaStream, side: string) {
  const source = audio.createMediaStreamSource(mic)
  if (side === 'mix') return source
  const splitter = audio.createChannelSplitter(2)
  const mono = audio.createGain()
  source.connect(splitter)
  splitter.connect(mono, side === 'right' ? 1 : 0)
  return mono
}

export async function usesDesktopDante() {
  const requested = new URLSearchParams(location.search).get('capture')
  if (requested === 'dante' || requested === 'desktop') {
    sessionStorage.setItem('efir-desktop-capture', requested)
  }
  const mode = sessionStorage.getItem('efir-desktop-capture')
  if (mode === 'dante') return true
  if (mode !== 'desktop' && !(window as Window & { chrome?: { webview?: unknown } }).chrome?.webview) return false

  const response = await fetch('/api/voice/input', { cache: 'no-store' })
  if (!response.ok) throw new Error(uiText("Не удалось определить вход микрофона."))
  return (await response.json()).capture === 'dante'
}
