import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { spawnTumbleweed, subscribeTumbleweeds as subscribe } from './tumbleweeds'

// Every desert a test opens is closed after it; closing the last one also drops the whistle, so
// each test starts with none.
const open: (() => void)[] = []
function subscribeTumbleweeds(listener: Parameters<typeof subscribe>[0]) {
  const unsubscribe = subscribe(listener)
  open.push(unsubscribe)
  return unsubscribe
}

class FakeAudio {
  static made: FakeAudio[] = []
  src: string
  currentTime = 0
  preload = ''
  play = vi.fn(() => Promise.resolve())
  pause = vi.fn()
  listeners: Record<string, () => void> = {}
  constructor(src: string) {
    this.src = src
    FakeAudio.made.push(this)
  }
  addEventListener(type: string, listener: () => void) {
    this.listeners[type] = listener
  }
}

function fakeAudioContext() {
  const node = () => ({ connect: vi.fn((next: unknown) => next), start: vi.fn(), stop: vi.fn(), gain: param(), frequency: param(), type: '', buffer: null })
  const param = () => ({ value: 0, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() })
  const made: ReturnType<typeof node>[] = []
  const track = () => {
    const n = node()
    made.push(n)
    return n
  }
  const resume = vi.fn(() => Promise.resolve())
  const Context = vi.fn(function (this: Record<string, unknown>) {
    this.currentTime = 0
    this.state = 'suspended'
    this.resume = resume
    this.suspend = vi.fn(() => Promise.resolve())
    this.sampleRate = 8000
    this.destination = {}
    this.createBufferSource = track
    this.createBiquadFilter = track
    this.createGain = track
    this.createOscillator = track
    this.createBuffer = () => ({ getChannelData: () => new Float32Array(10) })
  })
  return { Context, made, resume }
}

describe('tumbleweeds', () => {
  beforeEach(() => {
    FakeAudio.made = []
    vi.stubGlobal('Audio', FakeAudio)
  })

  afterEach(() => {
    open.splice(0).forEach((unsubscribe) => unsubscribe())
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('installs postboyTumbleweed on window', () => {
    expect(typeof window.postboyTumbleweed).toBe('function')
  })

  it('with no desert showing, the console call says so quietly and plays nothing', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    window.postboyTumbleweed?.()
    expect(info).toHaveBeenCalledWith(expect.stringContaining('tumbleweeds live in the desert'))
    expect(spawnTumbleweed()).toBe(false)
    expect(FakeAudio.made).toHaveLength(0)
  })

  it('spawns a fresh tumbleweed in the desert on every call', () => {
    const seen: number[] = []
    subscribeTumbleweeds((weed) => seen.push(weed.id))
    for (let i = 0; i < 30; i++) window.postboyTumbleweed?.()
    expect(new Set(seen).size).toBe(30)
  })

  it('restarts the one shared whistle instead of layering another', () => {
    subscribeTumbleweeds(() => {})
    spawnTumbleweed()
    FakeAudio.made[0].currentTime = 2.3
    spawnTumbleweed()
    expect(FakeAudio.made).toHaveLength(1)
    expect(FakeAudio.made[0].src).toMatch(/sounds\/tumbleweed\.mp3$/)
    expect(FakeAudio.made[0].currentTime).toBe(0)
    expect(FakeAudio.made[0].play).toHaveBeenCalledTimes(2)
  })

  it('does not give up on the clip when its own pause cut a play short', async () => {
    const { Context } = fakeAudioContext()
    vi.stubGlobal('AudioContext', Context)
    const unsubscribe = subscribeTumbleweeds(() => {})
    FakeAudio.made = []
    spawnTumbleweed()
    FakeAudio.made[0].play.mockRejectedValue(new DOMException('interrupted', 'AbortError'))
    spawnTumbleweed()
    await Promise.resolve()
    await Promise.resolve()
    expect(Context).not.toHaveBeenCalled()
    unsubscribe()
  })

  it('silences the whistle when the last desert goes', () => {
    const unsubscribe = subscribeTumbleweeds(() => {})
    spawnTumbleweed()
    unsubscribe()
    expect(FakeAudio.made[0].pause).toHaveBeenCalled()
  })

  it('stays silent until the first click and says why once', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const { Context } = fakeAudioContext()
    vi.stubGlobal('AudioContext', Context)
    subscribeTumbleweeds(() => {})
    spawnTumbleweed()
    FakeAudio.made[0].play.mockRejectedValue(new DOMException('blocked', 'NotAllowedError'))
    spawnTumbleweed()
    spawnTumbleweed()
    await Promise.resolve()
    await Promise.resolve()
    expect(info).toHaveBeenCalledTimes(1)
    expect(Context).not.toHaveBeenCalled()
  })

  it('plays the synthesized wind and whistle when the clip fails to load', () => {
    const { Context, made, resume } = fakeAudioContext()
    vi.stubGlobal('AudioContext', Context)
    subscribeTumbleweeds(() => {})
    spawnTumbleweed()
    FakeAudio.made[0].listeners.error()
    spawnTumbleweed()
    expect(Context).toHaveBeenCalledTimes(1)
    const started = made.filter((n) => n.start.mock.calls.length > 0)
    expect(started).toHaveLength(2) // the gust and the whistle
    expect(resume).toHaveBeenCalled() // made before any click, it starts suspended
    expect(FakeAudio.made[0].play).toHaveBeenCalledTimes(1)
  })
})
