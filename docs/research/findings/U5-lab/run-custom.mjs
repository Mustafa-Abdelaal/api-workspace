// Two cheap Playwright checks axe does not make: (1) what keeps moving under prefers-reduced-motion: reduce,
// (2) a Tab walk that finds keyboard traps and focus indicators that are missing or under 3:1.
import { launch } from './launch.mjs';
import { serve } from './serve.mjs';
import fs from 'node:fs';
const s = await serve(); const browser = await launch();
const ctx = await browser.newContext({ reducedMotion: 'reduce' }); const page = await ctx.newPage();
await page.goto('http://127.0.0.1:4317/'); await page.waitForTimeout(300);
// (1) animations still running with reduced motion on
const moving = await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').map((a) => {
  const el = a.effect?.target; const t = a.effect?.getTiming?.() ?? {};
  return { case: el?.closest?.('[data-case]')?.getAttribute('data-case') ?? el?.tagName, name: a.animationName ?? a.id, iterations: t.iterations, duration: t.duration };
}));
console.log('still moving under reduced motion:', moving.map((m) => `${m.case}(${m.name}, ${m.iterations === Infinity ? '∞' : m.iterations})`).join(' '));
// (2) Tab walk
const toRgb = (c) => c.match(/[\d.]+/g)?.map(Number) ?? [0, 0, 0, 0];
const walk = []; let last = null, same = 0, trap = null;
for (let i = 0; i < 120; i++) {
  await page.keyboard.press('Tab');
  const f = await page.evaluate(() => {
    const el = document.activeElement; if (!el || el === document.body) return null;
    const cs = getComputedStyle(el);
    let bgEl = el.parentElement, bg; while (bgEl && (bg = getComputedStyle(bgEl).backgroundColor) === 'rgba(0, 0, 0, 0)') bgEl = bgEl.parentElement;
    return { case: el.closest('[data-case]')?.getAttribute('data-case') ?? 'OUTSIDE', tag: el.tagName, label: el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 20),
      outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? cs.outlineColor : null, shadow: cs.boxShadow !== 'none' ? cs.boxShadow : null, bg: bg ?? 'rgb(255, 255, 255)' };
  });
  if (!f) break;
  const key = f.case + f.tag + f.label; same = key === last ? same + 1 : 0; last = key;
  if (same >= 3) { trap = f.case; break; }
  if (same === 0) walk.push(f);
}
const lum = ([r, g, b]) => { const c = [r, g, b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
// keep walking past a trap: focus each remaining focusable element directly (after a key press, so Chromium treats it as keyboard focus)
const rest = await page.evaluate(() => [...document.querySelectorAll('a[href],button,input,textarea,select,[tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled && e.offsetParent).length);
for (let i = 0; i < rest; i++) {
  await page.keyboard.press('Shift');
  const f = await page.evaluate((i) => {
    const el = [...document.querySelectorAll('a[href],button,input,textarea,select,[tabindex]:not([tabindex="-1"])')].filter((e) => !e.disabled && e.offsetParent)[i];
    el.focus(); const cs = getComputedStyle(el);
    let bgEl = el.parentElement, bg; while (bgEl && (bg = getComputedStyle(bgEl).backgroundColor) === 'rgba(0, 0, 0, 0)') bgEl = bgEl.parentElement;
    return { case: el.closest('[data-case]')?.getAttribute('data-case') ?? 'OUTSIDE', tag: el.tagName, label: el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 20),
      outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0 ? cs.outlineColor : null, shadow: cs.boxShadow !== 'none' ? cs.boxShadow : null, bg: bg ?? 'rgb(255, 255, 255)' };
  }, i);
  if (!walk.some((w) => w.case === f.case && w.tag === f.tag && w.label === f.label)) walk.push(f);
}
const weak = [];
for (const f of walk) {
  const col = f.outline ?? (f.shadow ? f.shadow.match(/rgba?\([^)]*\)/)?.[0] : null);
  if (!col) { weak.push(`${f.case}:none`); continue; }
  const r = ratio(toRgb(col), toRgb(f.bg)); if (r < 3) weak.push(`${f.case}:${r.toFixed(2)}`);
}
console.log('tab stops:', walk.length, '| trap at:', trap ?? 'none', '| focus indicator missing or <3:1:', weak.join(' '));
fs.writeFileSync(new URL('./results-custom.json', import.meta.url), JSON.stringify({ moving, trap, weak, stops: walk.map((f) => f.case) }, null, 2));
await browser.close(); s.close();
