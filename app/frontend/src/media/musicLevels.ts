// Tap the existing music graph. Opening a second Windows audio stream on each
// Play via captureStream can cause output devices to renegotiate the route.
const meters = new WeakMap<HTMLMediaElement, AnalyserNode[]>()

export function musicTap(element: HTMLMediaElement, context: AudioContext) {
  const splitter = context.createChannelSplitter(2)
  meters.set(element, [0,1].map(index => {
    const analyser = context.createAnalyser()
    analyser.fftSize = 512
    splitter.connect(analyser, index)
    return analyser
  }))
  return splitter
}

export function musicLevels(element: HTMLAudioElement) {
  return meters.get(element)
}
