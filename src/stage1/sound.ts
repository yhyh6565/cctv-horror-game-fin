import type { SoundCue } from './presentation'

/** 사건 소리는 브라우저에서 합성한다. 세션을 닫으면 모든 노드와 소리가 함께 정리된다. */
export class StageSound {
  private context: AudioContext | null = null
  private active: AudioBufferSourceNode | null = null
  private clunk: AudioBufferSourceNode | null = null
  private glass = new Set<AudioBufferSourceNode>()
  private doorNodes = new Set<StereoPannerNode>()
  private doorPan = 0

  async unlock() {
    try {
      if (!this.context || this.context.state === 'closed') this.context = new AudioContext()
      await this.context.resume()
      return this.context.state === 'running'
    } catch {
      return false
    }
  }

  suspend() {
    void this.context?.suspend().catch(() => {})
  }

  setDoorPan = (pan: number) => {
    this.doorPan = pan
    for (const node of this.doorNodes) node.pan.value = pan
  }

  play(cue: SoundCue) {
    if (cue === 'quiet-glass') {
      for (const source of this.glass) source.stop()
      this.glass.clear()
      return
    }
    const ctx = this.context
    if (!ctx || ctx.state !== 'running') return
    const [duration, hz, volume, pan] = SOUND[cue]
    if (this.active && ['door-open', 'lift', 'lift-stop', 'door-drone', 'scare', 'silence'].includes(cue)) {
      try { this.active.stop() } catch { /* 이미 감쇠가 끝난 소리 */ }
      this.active = null
    }
    if (cue === 'silence') this.clunk?.stop()
    if (!duration) return
    const count = Math.ceil(ctx.sampleRate * duration)
    const buffer = ctx.createBuffer(1, count, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let brown = 0
    let seed = 19
    for (let i = 0; i < count; i++) {
      const t = i / ctx.sampleRate
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
      const noise = seed / 0x80000000 - 1
      brown = brown * 0.94 + noise * 0.06
      const wave = Math.sin(t * Math.PI * 2 * hz * (1 + 0.09 * Math.sin(t * 9)))
      const local = cue === 'tap' ? t % 0.21 : cue === 'crack' ? Math.max(0, t - .315) : t
      const edge = Math.min(1, local / 0.015)
      data[i] = (wave * 0.42 + (hz > 200 ? noise * 0.4 : brown * 1.8)) * edge * (1 - local / (cue === 'tap' ? 0.21 : duration)) ** 1.6
    }
    const source = ctx.createBufferSource()
    source.buffer = buffer
    const gain = ctx.createGain()
    gain.gain.value = volume
    const stereo = ctx.createStereoPanner()
    const atDoor = cue.startsWith('door-')
    stereo.pan.value = atDoor ? this.doorPan : pan
    if (atDoor) this.doorNodes.add(stereo)
    source.connect(gain).connect(stereo).connect(ctx.destination)
    source.start()
    if (cue === 'clunk') this.clunk = source
    if (cue === 'tap' || cue === 'scratch') this.glass.add(source)
    if (cue === 'lift' || cue === 'door-drone') this.active = source
    source.onended = () => {
      if (this.clunk === source) this.clunk = null
      this.glass.delete(source)
      this.doorNodes.delete(stereo)
      if (this.active === source) this.active = null
      source.disconnect()
      gain.disconnect()
      stereo.disconnect()
    }
  }

  close() {
    if (this.context && this.context.state !== 'closed') void this.context.close()
    this.context = null
    this.clunk = null
    this.active = null
    this.glass.clear()
    this.doorNodes.clear()
  }
}

const SOUND: Record<SoundCue, readonly [duration: number, frequency: number, volume: number, pan: number]> = {
  crack: [.54, 1180, .29, -.25],
  strain: [0.48, 246, 0.19, -0.39],
  win: [1.15, 198, 0.19, -0.16],
  answer: [0.27, 108, 0.18, -0.27],
  'reverse-scratch': [0.8, 630, 0.22, 0.86],
  mist: [1.45, 534, 0.055, 0],
  'quiet-glass': [0, 0, 0, 0],
  clunk: [0.115, 83, 0.24, 0.12],
  ding: [0.78, 770, 0.10, 0],
  'door-close': [0.8, 76, 0.13, 0.4],
  'door-open': [0.7, 92, 0.14, 0.44],
  lift: [3.1, 55, 0.14, 0],
  'lift-stop': [0.3, 440, 0.12, 0],
  pulse: [0.13, 165, 0.16, -0.12],
  bang: [0.35, 68, 0.7, -0.32],
  tap: [0.42, 118, 0.26, -0.32],
  scratch: [1.0, 620, 0.17, -0.32],
  scare: [0.55, 237, 0.55, -0.22],
  'door-slit': [0.75, 522, 0.15, 0.62],
  'door-strain': [1.05, 117, 0.28, 0.62],
  'door-drone': [1.6, 47, 0.38, 0.62],
  silence: [0, 0, 0, 0],
}
