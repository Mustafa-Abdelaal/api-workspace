import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  EYE_RINGS,
  clearEye,
  clickRedStar,
  getEyeState,
  ringTomoe,
  setEye,
  setEyeStage,
  subscribeEye,
  toggleEye,
} from './sharingan'

describe('sharingan', () => {
  afterEach(() => {
    setEyeStage(false)
    vi.restoreAllMocks()
  })

  it('installs the console hook in every build', () => {
    expect(typeof window.postboyEye).toBe('function')
    expect(typeof window.postboyEye?.clear).toBe('function')
  })

  it('toggles the eye on and off from the console while the Duelist stage shows', () => {
    setEyeStage(true)
    window.postboyEye?.()
    expect(getEyeState().on).toBe(true)
    window.postboyEye?.()
    expect(getEyeState().on).toBe(false)
  })

  it('clear() turns the eye off and stays off when called again', () => {
    setEyeStage(true)
    toggleEye()
    window.postboyEye?.clear()
    expect(getEyeState().on).toBe(false)
    window.postboyEye?.clear()
    expect(getEyeState().on).toBe(false)
  })

  it('does nothing in Wanderer (no stage): the calls return quietly with a one-line note', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined)
    expect(setEye(true)).toBe(false)
    expect(toggleEye()).toBe(false)
    expect(clickRedStar()).toBe(false)
    window.postboyEye?.()
    window.postboyEye?.clear()
    expect(getEyeState()).toEqual({ on: false, stars: 0 })
    expect(info).toHaveBeenCalledTimes(2)
  })

  it('turns off when the stage goes away (the theme switches to Wanderer)', () => {
    setEyeStage(true)
    toggleEye()
    setEyeStage(false)
    expect(getEyeState().on).toBe(false)
  })

  it('wakes the eye on the third red star and clicking a star while it is on turns it off', () => {
    setEyeStage(true)
    clickRedStar()
    expect(getEyeState()).toEqual({ on: false, stars: 1 })
    clickRedStar()
    expect(getEyeState()).toEqual({ on: false, stars: 2 })
    clickRedStar()
    expect(getEyeState()).toEqual({ on: true, stars: 0 })
    clickRedStar()
    expect(getEyeState().on).toBe(false)
  })

  it('tells subscribers about changes and not about no-ops', () => {
    setEyeStage(true)
    const listener = vi.fn()
    const unsubscribe = subscribeEye(listener)
    clearEye()
    expect(listener).not.toHaveBeenCalled()
    toggleEye()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
    toggleEye()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('draws three rings with three tomoe each, the middle ring turned 60° off the others', () => {
    expect(EYE_RINGS).toHaveLength(3)
    const [outer, middle, inner] = EYE_RINGS.map((ring) => ringTomoe(ring))
    for (const tomoe of [outer, middle, inner]) expect(tomoe).toHaveLength(3)
    expect(outer.map((t) => t.rotate)).toEqual(inner.map((t) => t.rotate))
    expect(middle[0].rotate - outer[0].rotate).toBe(60)
  })
})
