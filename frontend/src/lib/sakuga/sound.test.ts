import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

class FakeParam {
  value = 0
  setValueAtTime = vi.fn()
  linearRampToValueAtTime = vi.fn()
  exponentialRampToValueAtTime = vi.fn()
  cancelScheduledValues = vi.fn()
}

class FakeNode {
  connect = vi.fn()
  disconnect = vi.fn()
  start = vi.fn()
  stop = vi.fn()
  type = ''
  buffer: unknown = null
  gain = new FakeParam()
  frequency = new FakeParam()
  Q = new FakeParam()
  threshold = new FakeParam()
  ratio = new FakeParam()
  attack = new FakeParam()
  release = new FakeParam()
}

const created: { gains: FakeNode[] } = { gains: [] }

class FakeAudioContext {
  currentTime = 1
  sampleRate = 100
  state = 'running'
  destination = new FakeNode()
  createGain() {
    const node = new FakeNode()
    created.gains.push(node)
    return node
  }
  createBufferSource = () => new FakeNode()
  createBiquadFilter = () => new FakeNode()
  createOscillator = () => new FakeNode()
  createDynamicsCompressor = () => new FakeNode()
  createBuffer = () => ({ getChannelData: () => new Float32Array(100) })
  resume = () => Promise.resolve()
}

describe('sakuga sound engine', () => {
  let sound: typeof import('./sound')

  beforeEach(async () => {
    vi.resetModules()
    created.gains = []
    sound = await import('./sound')
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('returns false when the browser has no AudioContext', () => {
    sound.unlockSound()

    expect(sound.play('send-ok', 'wanderer')).toBe(false)
    expect(sound.soundStartCount()).toBe(0)
  })

  it('returns false until a gesture or the Sound switch has unlocked audio', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)

    expect(sound.play('send-ok', 'wanderer')).toBe(false)

    window.dispatchEvent(new Event('pointerdown'))

    expect(sound.play('send-ok', 'wanderer')).toBe(true)
  })

  it('plays nothing for an unknown effect id and for one without a sound', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    sound.unlockSound()

    expect(sound.play('no-such-effect', 'duelist')).toBe(false)
    expect(sound.play('search-results', 'duelist')).toBe(false)
    expect(sound.soundStartCount()).toBe(0)
    expect(sound.hasSound('tree-hover')).toBe(true)
    expect(sound.hasSound('no-such-effect')).toBe(false)
  })

  it('starts all 20 hovers within 400 ms and chokes the previous voice in 6 ms each time', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    sound.unlockSound()

    for (let i = 0; i < 20; i++) expect(sound.play('tree-hover', 'wanderer', 1)).toBe(true)

    expect(sound.soundStartCount()).toBe(20)
    // The master gain is first; each type voice then makes its output gain and its tick envelope.
    const outputs = created.gains.filter((_, index) => index > 0 && index % 2 === 1)
    expect(outputs).toHaveLength(20)
    for (const old of outputs.slice(0, 19)) {
      const [target, at] = old.gain.linearRampToValueAtTime.mock.calls[0]
      expect(target).toBe(0)
      expect(at).toBeCloseTo(1.006, 6)
      expect(old.gain.setValueAtTime).toHaveBeenCalled()
    }
    // The newest voice has not been choked.
    expect(outputs[19].gain.linearRampToValueAtTime).not.toHaveBeenCalled()
  })

  it('different effects overlap without choking each other', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    sound.unlockSound()

    sound.play('send-ok', 'duelist')
    sound.play('run-pass', 'duelist')

    expect(sound.soundStartCount()).toBe(2)
    for (const node of created.gains) expect(node.gain.cancelScheduledValues).not.toHaveBeenCalled()
  })

  it('response-slam picks its recipe by status', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    sound.unlockSound()

    expect(sound.play('response-slam', 'wanderer', 1, { status: 200 })).toBe(true)
    expect(sound.play('response-slam', 'wanderer', 1, { status: 404 })).toBe(true)
    expect(sound.play('response-slam', 'wanderer', 1, { status: 503 })).toBe(true)
    expect(sound.soundStartCount()).toBe(3)
  })

  it('sets the master gain to half the volume', () => {
    vi.stubGlobal('AudioContext', FakeAudioContext)
    sound.setVolume(60)
    sound.unlockSound()

    expect(created.gains[0].gain.value).toBeCloseTo(0.3, 6)

    sound.setVolume(100)
    expect(created.gains[0].gain.value).toBe(0.5)
  })

  it('gain: typing is fixed at 1; the rest follows the level; step-combo grows to a cap', () => {
    expect(sound.gainFor('type-key', 'anime')).toBe(1)
    expect(sound.gainFor('search-key', 'subtle')).toBe(1)
    expect(sound.gainFor('tree-hover', 'crazy')).toBe(1)
    expect(['subtle', 'bold', 'crazy', 'anime'].map((level) => sound.gainFor('send-ok', level as 'subtle'))).toEqual([
      0.8, 1, 1.1, 1.2,
    ])
    expect(sound.gainFor('step-combo', 'bold', 1)).toBeCloseTo(0.92, 6)
    expect(sound.gainFor('step-combo', 'bold', 50)).toBe(1.5)
  })
})
