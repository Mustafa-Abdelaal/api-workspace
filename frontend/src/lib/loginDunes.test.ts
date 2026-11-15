import { describe, expect, it } from 'vitest'
import { DUNES, dunePath, duneTop } from './loginDunes'

describe('loginDunes', () => {
  it('draws each dune as its two curves closed along the bottom of its box', () => {
    expect(dunePath(DUNES.far)).toBe('M0,150 Q100,75 200,120 Q300,165 400,110 L400,220 L0,220 Z')
    expect(dunePath(DUNES.near)).toBe('M0,64 Q140,14 260,66 Q380,118 400,48 L400,108 L0,108 Z')
  })

  it('gives the dune height at the ends and at a joint exactly', () => {
    // The stage's −5% edge is the viewBox's x=0; the joint at x=200 is fraction 0.5.
    expect(duneTop(DUNES.far, -0.05)).toBeCloseTo(220 - 150, 3)
    expect(duneTop(DUNES.far, 0.5)).toBeCloseTo(220 - 120, 3)
    expect(duneTop(DUNES.mid, 1.05)).toBeCloseTo(160 - 120, 3)
  })

  it('clamps fractions past either edge to the dune ends', () => {
    expect(duneTop(DUNES.near, -1)).toBeCloseTo(duneTop(DUNES.near, -0.05), 6)
    expect(duneTop(DUNES.near, 3)).toBeCloseTo(duneTop(DUNES.near, 1.05), 6)
  })

  // WandererScenery places its standing objects with fixed classes; these are the numbers
  // behind them (the dune's height at the spot, minus how far the object sinks in). If a dune
  // changes shape, this fails and the classes need the new numbers.
  it.each([
    ['windmill', 'far', 0.22, 6, 109],
    ['mid saguaro', 'mid', 0.82, 6, 85],
    ['near saguaro', 'near', 0.08, 6, 52],
    ['signpost', 'near', 0.74, 8, 23],
    ['skull', 'near', 0.29, 10, 58],
    ['campfire', 'near', 0.87, 8, 12],
  ] as const)('the %s stands on its dune', (_name, dune, fraction, sink, bottom) => {
    expect(Math.round(duneTop(DUNES[dune], fraction) - sink)).toBe(bottom)
  })
})
