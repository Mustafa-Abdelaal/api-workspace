// WCAG 2.2 contrast of today's JSON type colours on the panel surfaces, and how far apart they stay
// for people with red-green colour blindness (Machado et al. 2009 deuteranopia/protanopia matrices, severity 1).
// Usage: node contrast.mjs
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const unlin = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
function oklch(L, C, H) { const a = C * Math.cos((H * Math.PI) / 180), b = C * Math.sin((H * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((x) => unlin(Math.min(1, Math.max(0, x)))) }
const Y = (rgb) => { const [r, g, b] = rgb.map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
const ratio = (a, b) => { const [x, y] = [Y(a), Y(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const M = { deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]], protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]] }
const sim = (rgb, m) => { const l = rgb.map(lin); return m.map((row) => unlin(Math.min(1, Math.max(0, row[0] * l[0] + row[1] * l[1] + row[2] * l[2])))) }
// OKLab distance, as a rough "how different do two colours look"
function toLab(rgb) { const [r, g, b] = rgb.map(lin); const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b); return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s] }
const dE = (a, b) => Math.hypot(...toLab(a).map((v, i) => v - toLab(b)[i]))
const themes = {
  'Wanderer card': { bg: oklch(1, 0, 0), string: hex('#166534'), number: hex('#1d4ed8'), boolean: hex('#a16207'), null: oklch(0.38, 0.025, 55) },
  'Duelist card': { bg: oklch(0.205, 0.014, 247), string: hex('#4ade80'), number: hex('#60a5fa'), boolean: hex('#facc15'), null: oklch(0.708, 0.012, 230) },
}
for (const [name, t] of Object.entries(themes)) {
  console.log(`\n${name}`)
  for (const k of ['string', 'number', 'boolean', 'null']) console.log(`  ${k.padEnd(8)} contrast ${ratio(t[k], t.bg).toFixed(1)}:1`)
  for (const [a, b] of [['string', 'boolean'], ['string', 'number'], ['number', 'boolean']]) {
    const d = { normal: dE(t[a], t[b]), deutan: dE(sim(t[a], M.deutan), sim(t[b], M.deutan)), protan: dE(sim(t[a], M.protan), sim(t[b], M.protan)) }
    console.log(`  ${a}/${b} OKLab distance: normal ${d.normal.toFixed(2)}, deutan ${d.deutan.toFixed(2)}, protan ${d.protan.toFixed(2)}`)
  }
}
