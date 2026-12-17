// U5 lab: contrast of Postboy's method and status colours on the surfaces they sit on, in both themes,
// and how far apart they stay for colour-blind users (Machado et al. 2009 simulation, severity 1.0).
// Token values are copied from frontend/src/index.css and tailwindcss@4 theme.css (see README).
// Run: node lab/contrast.mjs   (needs culori in a scratch node_modules)
import { parse, converter, wcagContrast, differenceCiede2000, formatHex } from 'culori';

const tw = {
  'blue-400': 'oklch(70.7% 0.165 254.624)', 'blue-700': 'oklch(48.8% 0.243 264.376)',
  'green-400': 'oklch(79.2% 0.209 151.711)', 'green-500': 'oklch(72.3% 0.219 149.579)',
  'green-700': 'oklch(52.7% 0.154 150.069)', 'green-800': 'oklch(44.8% 0.119 151.328)',
  'yellow-400': 'oklch(85.2% 0.199 91.936)', 'yellow-700': 'oklch(55.4% 0.135 66.442)', 'yellow-800': 'oklch(47.6% 0.114 61.907)',
  'orange-400': 'oklch(75% 0.183 55.934)', 'orange-500': 'oklch(70.5% 0.213 47.604)', 'orange-800': 'oklch(47% 0.157 37.304)',
  'red-400': 'oklch(70.4% 0.191 22.216)', 'red-500': 'oklch(63.7% 0.237 25.331)', 'red-700': 'oklch(50.5% 0.213 27.518)',
};
const surfaces = {
  light: { background: 'oklch(0.99 0.004 55)', card: 'oklch(1 0 0)', popover: 'oklch(0.97 0.006 55)', muted: 'oklch(0.91 0.02 55)',
    accent: 'oklch(0.90 0.05 45)', sidebar: 'oklch(0.92 0.025 55)', 'sidebar-accent': 'oklch(0.87 0.05 45)' },
  dark: { background: 'oklch(0.145 0.012 247)', card: 'oklch(0.205 0.014 247)', popover: 'oklch(0.24 0.016 247)', muted: 'oklch(0.269 0.014 247)',
    accent: 'oklch(0.32 0.045 212)', sidebar: 'oklch(0.205 0.018 247)', 'sidebar-accent': 'oklch(0.30 0.05 212)' },
};
const method = { GET: ['blue-700', 'blue-400'], POST: ['green-800', 'green-400'], PUT: ['yellow-800', 'yellow-400'],
  PATCH: ['orange-800', 'orange-400'], DELETE: ['red-700', 'red-400'] };
const status = { '2xx': ['green-700', 'green-400'], '3xx': ['blue-700', 'blue-400'], '4xx': ['yellow-700', 'yellow-400'], '5xx': ['red-700', 'red-400'] };
const other = { 'muted-foreground': ['oklch(0.38 0.025 55)', 'oklch(0.708 0.012 230)'], 'primary (focus ring)': ['oklch(0.5534 0.1739 38.4)', 'oklch(0.8614 0.1189 212.25)'] };
const col = (v) => parse(tw[v] ?? v);
const rgb = converter('rgb'); const lrgb = converter('lrgb');

function table(title, rows, minimum) {
  const out = { title, minimum, rows: [] };
  for (const [name, [l, d]] of Object.entries(rows)) {
    for (const [theme, c] of [['light', l], ['dark', d]]) {
      const ratios = Object.fromEntries(Object.entries(surfaces[theme]).map(([s, bg]) => [s, +wcagContrast(col(c), parse(bg)).toFixed(2)]));
      const worst = Object.entries(ratios).sort((a, b) => a[1] - b[1])[0];
      out.rows.push({ name, theme, token: c, hex: formatHex(rgb(col(c))), worst: `${worst[1]} on ${worst[0]}`, pass: worst[1] >= minimum, ratios });
    }
  }
  return out;
}

const M = {
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
};
function simulate(c, m) {
  const { r, g, b } = lrgb(c); const clamp = (x) => Math.min(1, Math.max(0, x));
  return { mode: 'lrgb', r: clamp(m[0][0] * r + m[0][1] * g + m[0][2] * b), g: clamp(m[1][0] * r + m[1][1] * g + m[1][2] * b), b: clamp(m[2][0] * r + m[2][1] * g + m[2][2] * b) };
}
const de = differenceCiede2000();
function separation(title, set) {
  const names = Object.keys(set); const res = { title, pairs: [] };
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const a = col(set[names[i]]), b = col(set[names[j]]);
    const row = { pair: `${names[i]} / ${names[j]}`, normal: +de(a, b).toFixed(1) };
    for (const [k, m] of Object.entries(M)) row[k] = +de(simulate(a, m), simulate(b, m)).toFixed(1);
    res.pairs.push(row);
  }
  return res;
}

const result = {
  generated: new Date().toISOString(),
  text: [table('Method colours (text, 4.5:1)', method, 4.5), table('Status-code colours (text, 4.5:1)', status, 4.5), table('Other text and the focus ring', other, 4.5)],
  nonText: table('Run outcome bars and dots (non-text, 3:1)', { 'pass bar green-500': ['green-500', 'green-500'], 'warn bar orange-500': ['orange-500', 'orange-500'], 'fail bar red-500': ['red-500', 'red-500'] }, 3),
  colourBlind: [
    separation('Method colours, light theme', Object.fromEntries(Object.entries(method).map(([k, v]) => [k, v[0]]))),
    separation('Method colours, dark theme', Object.fromEntries(Object.entries(method).map(([k, v]) => [k, v[1]]))),
    separation('Run outcome bars (both themes)', { pass: 'green-500', warn: 'orange-500', fail: 'red-500' }),
  ],
};
console.log(JSON.stringify(result, null, 1));
