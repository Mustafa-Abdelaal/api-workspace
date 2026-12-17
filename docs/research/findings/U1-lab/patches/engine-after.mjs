// The "after" engine: three small changes to frontend/src/lib/sakuga/engine.ts, applied as exact
// text replacements so the lab measures the real engine with only these lines different.
// 1. Read the protected regions (dialogs, response body) at most every 250 ms, not every frame.
// 2. Drop dead particles in place instead of allocating a new array every frame.
// 3. Hide the canvas when the last particle dies, and show it again on the next effect.
export const PATCHES = [
  [
    `  const guards = Array.from(document.querySelectorAll(PROTECTED_SELECTOR), (el) => el.getBoundingClientRect())`,
    `  const now = performance.now()
  if (now - guardsAt > 250) { guardsAt = now; guardsCache = Array.from(document.querySelectorAll(PROTECTED_SELECTOR), (el) => el.getBoundingClientRect()) }
  const guards = guardsCache`,
  ],
  [
    `function draw(): void {`,
    `let guardsAt = -Infinity
let guardsCache = []
function draw(): void {`,
  ],
  [
    `  particles = particles.filter((particle) => particle.age < particle.life)`,
    `  let live = 0
  for (const particle of particles) if (particle.age < particle.life) particles[live++] = particle
  particles.length = live`,
  ],
  [
    `  if (particles.length > 0) requestFrame()
  else lastFrame = undefined`,
    `  if (particles.length > 0) requestFrame()
  else { lastFrame = undefined; guardsAt = -Infinity; if (canvas) canvas.style.display = 'none' }`,
  ],
  [
    `function requestFrame(): void {`,
    `function requestFrame(): void {
  if (canvas && canvas.style.display) canvas.style.display = ''`,
  ],
]

// 4. The screen shake as one Web Animation with plain lengths on the app root, instead of two
//    classes (one of them sets an inherited custom property, so adding and removing it restyles
//    every element in the app).
export const SHAKE_PATCH = [
  `  pulse(root, SCREEN_SHAKES[nearest], 420)`,
  `  const a = nearest
  const k = (x, y) => ({ transform: \`translate(\${(a * x).toFixed(2)}px, \${(a * y).toFixed(2)}px)\` })
  root.getAnimations().forEach((anim) => anim.id === 'sakuga-shake' && anim.cancel())
  root.animate([k(0, 0), { ...k(-1, 0.4), offset: 0.12 }, { ...k(1, -0.4), offset: 0.3 }, { ...k(-0.7, 0.3), offset: 0.48 }, { ...k(0.5, -0.2), offset: 0.66 }, { ...k(-0.25, 0), offset: 0.84 }, k(0, 0)], { duration: 400, easing: 'linear', id: 'sakuga-shake' })`,
]
