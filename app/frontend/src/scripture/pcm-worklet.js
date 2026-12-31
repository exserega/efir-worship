class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.packet = new ArrayBuffer(5120)
    this.samples = new DataView(this.packet)
    this.position = 0
    // Allow short inference bursts while keeping the oldest queued audio under five seconds.
    this.credits = 30
    this.port.onmessage = () => { this.credits++ }
  }

  process(inputs) {
    const signal = inputs[0]?.[0]
    if (!signal) return true
    for (const value of signal) {
      this.samples.setInt16(this.position, Math.max(-32768, Math.min(32767, value * 32768)), true)
      this.position += 2
      if (this.position === this.packet.byteLength) {
        if (!this.credits) {
          this.port.postMessage('overflow')
          return false
        }
        this.port.postMessage(this.packet, [this.packet])
        this.credits--
        this.packet = new ArrayBuffer(5120)
        this.samples = new DataView(this.packet)
        this.position = 0
      }
    }
    return true
  }
}

registerProcessor('efir-voice-capture', VoiceCapture)
