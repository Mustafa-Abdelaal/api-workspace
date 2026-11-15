/**
 * The Wanderer login stage's three dune silhouettes (ADR-023 §3.6), as quadratic Bézier
 * segments in each dune's own SVG viewBox (400 wide, `height` tall). `WandererBackdrop` draws
 * the dunes from these, and the scenery that stands or travels on a dune (LOGIN-STAGE-MOTION
 * slices d and e: the windmill, the rider, the telegraph poles, the dust devil, tumbleweeds)
 * reads their height from `duneTop`, so an object always sits on the sand it is drawn on.
 *
 * Each dune's SVG is 110% of the stage wide and starts at −5%, so a fraction of the stage
 * width maps to the viewBox x as `(fraction + 0.05) / 1.1 * 400`.
 */

/** One quadratic segment: start x, start y, control x, control y, end x, end y. */
type Segment = readonly [number, number, number, number, number, number]

export interface Dune {
  /** The SVG's height in px (the viewBox height, drawn 1:1). */
  height: number
  segments: readonly Segment[]
}

export const DUNES = {
  far: { height: 220, segments: [[0, 150, 100, 75, 200, 120], [200, 120, 300, 165, 400, 110]] },
  mid: { height: 160, segments: [[0, 110, 120, 160, 220, 95], [220, 95, 320, 30, 400, 120]] },
  near: { height: 108, segments: [[0, 64, 140, 14, 260, 66], [260, 66, 380, 118, 400, 48]] },
} as const satisfies Record<'far' | 'mid' | 'near', Dune>

/** The filled SVG path of a dune: its top edge, closed along the bottom of its viewBox. */
export function dunePath(dune: Dune): string {
  const [first] = dune.segments
  const curves = dune.segments.map(([, , cx, cy, x1, y1]) => `Q${cx},${cy} ${x1},${y1}`).join(' ')
  return `M${first[0]},${first[1]} ${curves} L400,${dune.height} L0,${dune.height} Z`
}

function quad(a: number, control: number, b: number, t: number): number {
  return (1 - t) * (1 - t) * a + 2 * t * (1 - t) * control + t * t * b
}

/** Height in px of a dune's top edge above the stage's bottom, at a fraction (0..1) of the stage width. */
export function duneTop(dune: Dune, fraction: number): number {
  const vx = Math.min(400, Math.max(0, ((fraction + 0.05) / 1.1) * 400))
  for (const [x0, y0, cx, cy, x1, y1] of dune.segments) {
    if (vx < x0 || vx > x1) continue
    // x(t) rises monotonically along each segment, so bisect for the t that reaches vx.
    let lo = 0
    let hi = 1
    for (let i = 0; i < 24; i++) {
      const t = (lo + hi) / 2
      if (quad(x0, cx, x1, t) < vx) lo = t
      else hi = t
    }
    return dune.height - quad(y0, cy, y1, (lo + hi) / 2)
  }
  return 0
}
