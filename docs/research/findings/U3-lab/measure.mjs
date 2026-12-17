// U3 lab: measures the sidebar tree demo in a real Chromium and writes results-*.json and PNGs.
// Usage: node measure.mjs demo.html results   (after npm install; CHROME_PATH=/path/to/chrome overrides the browser).
import { launch } from './launch.mjs';
import fs from 'node:fs';
import path from 'node:path';
const [demo, out] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 820 }, deviceScaleFactor: 1 });
const url = (q) => 'file://' + path.resolve(demo) + '?' + new URLSearchParams(q);

async function geometry(q) {
  await page.goto(url({ ...q, open: 'all' }));
  return page.evaluate(() => {
    const sb = document.getElementById('sb').getBoundingClientRect();
    const firstGlyph = (row) => {
      const g = row.querySelector('svg.chev, .m'); return Math.round(g.getBoundingClientRect().left - sb.left);
    };
    const nameX = (row) => Math.round(row.querySelector('.name').getBoundingClientRect().left - sb.left);
    const rows = [...document.querySelectorAll('.row')];
    const perLevel = {};
    for (const r of rows) {
      const l = +r.dataset.lvl; const kind = r.classList.contains('folder') ? 'folder' : 'endpoint';
      perLevel[l] ??= {}; perLevel[l][kind] ??= { firstGlyph: firstGlyph(r), name: nameX(r) };
    }
    // parent folder vs its first child endpoint
    const pairs = [];
    for (const k of document.querySelectorAll('.kids')) {
      const parent = document.querySelector(`.row[data-id="${k.dataset.parent}"]`);
      const ep = [...k.children].find((c) => c.classList?.contains('ep'));
      if (!ep) continue;
      const eps = [...k.children].filter((c) => c.classList?.contains('ep'));
      const xs = eps.map(nameX);
      pairs.push({ parentLevel: +parent.dataset.lvl,
        childGlyphMinusParentGlyph: firstGlyph(ep) - firstGlyph(parent),
        childGlyphMinusParentName: firstGlyph(ep) - nameX(parent),
        childNameMinusParentName: nameX(ep) - nameX(parent),
        siblingNameRaggedPx: Math.max(...xs) - Math.min(...xs) });
    }
    const deepest = rows.filter((r) => r.classList.contains('ep')).sort((a, b) => b.dataset.lvl - a.dataset.lvl)[0];
    const nameEl = deepest.querySelector('.name');
    return { perLevel, pairs, deepest: { level: +deepest.dataset.lvl + 1, nameX: nameX(deepest), nameWidthPx: Math.round(nameEl.getBoundingClientRect().width) } };
  });
}

const results = {};
for (const design of ['current', 'a', 'b', 'c']) for (const role of ['editor', 'viewer']) {
  if (design !== 'current' && role === 'viewer') continue;
  for (const width of ['220', '256', '320']) results[`${design}/${role}/${width}`] = await geometry({ design, role, width, theme: 'light' });
}
fs.writeFileSync(path.join(out, 'results-geometry.json'), JSON.stringify(results, null, 1));

// Contrast of guide, band and method colours against the sidebar, composited in a canvas.
const contrast = {};
for (const theme of ['light', 'dark']) {
  await page.goto(url({ theme }));
  contrast[theme] = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d', { willReadFrequently: true });
    const px = (bg, fg) => { x.clearRect(0, 0, 1, 1); x.fillStyle = bg; x.fillRect(0, 0, 1, 1); if (fg) { x.fillStyle = fg; x.fillRect(0, 0, 1, 1); } return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = ([r, g, b]) => { const f = (u) => { u /= 255; return u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const [l1, l2] = [lum(a), lum(b)].sort((p, q) => q - p); return +((l1 + 0.05) / (l2 + 0.05)).toFixed(2); };
    const bg = px(v('--sidebar'));
    const border = v('--border');
    const items = {
      'current guide (border at 50%)': `color-mix(in oklab, ${border} 50%, transparent)`,
      'candidate guide (faint)': v('--guide'), 'candidate guide (active)': v('--guide-active'),
      'candidate band (B)': v('--band'), 'response JSON tree guide (foreground 20%)': `color-mix(in oklab, ${v('--fg')} 20%, transparent)`, 'muted-foreground text': v('--muted-fg'),
      'VS Code guide #585858 (dark ref)': '#585858', 'VS Code guide #a9a9a9 (light ref)': '#a9a9a9',
    };
    const outp = { sidebarRgb: bg };
    for (const [k, col] of Object.entries(items)) { const p = px(v('--sidebar'), col); outp[k] = { rgb: p, ratio: ratio(p, bg) }; }
    return outp;
  });
}
fs.writeFileSync(path.join(out, 'results-contrast.json'), JSON.stringify(contrast, null, 1));

// Screenshots: each design, light and dark, the Refunds folder's first endpoint selected.
await page.goto(url({ design: 'a', open: 'some' }));
const focusId = await page.evaluate(() => [...document.querySelectorAll('.row.ep')].find((r) => r.closest('.kids')?.dataset.parent && document.querySelector(`.row[data-id="${r.closest('.kids').dataset.parent}"] .name`).textContent === 'Refunds').dataset.id);
for (const design of ['current', 'a', 'b', 'c']) for (const theme of ['light', 'dark']) {
  await page.goto(url({ design, theme, role: 'editor', open: 'some', focus: focusId }));
  const sb = await page.$('#sb');
  await sb.screenshot({ path: path.join(out, `tree-${design}-${theme}.png`) });
}
// Deep nesting at 256px, everything open, scrolled to the 12-level chain.
for (const design of ['current', 'a', 'b', 'c']) {
  await page.goto(url({ design, theme: 'light', role: 'editor', open: 'all' }));
  await page.evaluate(() => { const r = [...document.querySelectorAll('.row.folder')].find((x) => x.textContent.includes('Level 9')); r.scrollIntoView({ block: 'center' }); });
  await (await page.$('#sb')).screenshot({ path: path.join(out, `deep-${design}.png`) });
}
await browser.close();
console.log(JSON.stringify({ results, contrast }, null, 1));
// C only: a scrolled view (pinned parents) and a focused folder (breadcrumb).
{
  const b2 = await launch();
  const p2 = await b2.newPage({ viewport: { width: 1000, height: 820 } });
  for (const theme of ['light', 'dark']) {
    await p2.goto(url({ design: 'c', theme, role: 'editor', open: 'all' }));
    await p2.evaluate(() => { const r = [...document.querySelectorAll('.row.ep')].find((x) => x.closest('.kids')?.dataset.parent && document.querySelector(`.row[data-id="${x.closest('.kids').dataset.parent}"] .name`).textContent === 'Adjustments'); const sb = document.getElementById('sb'); sb.scrollTop = r.getBoundingClientRect().top - sb.getBoundingClientRect().top - 70; });
    await (await p2.$('#sb')).screenshot({ path: path.join(out, `sticky-c-${theme}.png`) });
  }
  await p2.goto(url({ design: 'c', theme: 'light', role: 'editor', open: 'all' }));
  await p2.evaluate(() => { const f = [...document.querySelectorAll('.row.folder')].find((x) => x.textContent.startsWith('Level 9')); f.querySelector('[data-hoist]').click(); });
  await (await p2.$('#sb')).screenshot({ path: path.join(out, `focus-c-light.png`) });
  await b2.close();
}
