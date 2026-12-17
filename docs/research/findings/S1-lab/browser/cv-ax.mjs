// Clean test: content-visibility mode x accessibility on/off, a fresh page per case.
// "AX on" = Chrome builds its accessibility tree, as it does when a screen reader or other assistive tool is running.
import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const args = chromium.args.filter((a) => !a.startsWith('--enable-features') && !a.startsWith('--disable-features') && a !== '--single-process');
const b = await puppeteer.launch({ executablePath: await chromium.executablePath(), args, headless: true });
const CSS = { none: '', row: '.r{content-visibility:auto;contain-intrinsic-size:auto 24px}', block: '.blk{content-visibility:auto;contain-intrinsic-size:auto 1200px}' };
for (const n of [5000, 20000]) for (const mode of ['none', 'block', 'row']) for (const ax of [false, true]) {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 });
  const cdp = await p.createCDPSession();
  await p.setContent(`<style>body{margin:0;font:13px system-ui}#t{height:600px;overflow:auto}.r{display:flex;gap:6px;padding:2px 8px;height:20px}${CSS[mode]}</style><div id=t role=tree aria-label=Response></div>`);
  if (ax) { await cdp.send('Accessibility.enable'); await cdp.send('Accessibility.getFullAXTree'); }
  const res = await p.evaluate(async (n, mode) => {
    const row = (i) => `<div class=r role=treeitem aria-level=${1 + (i % 4)} aria-expanded=false><span>›</span><span>field_${i}</span><span>:</span><span>"value number ${i}"</span><span>string</span></div>`;
    let h = '';
    if (mode === 'block') for (let s = 0; s < n; s += 50) { h += '<div class=blk role=none>'; for (let i = s; i < Math.min(n, s + 50); i++) h += row(i); h += '</div>'; }
    else for (let i = 0; i < n; i++) h += row(i);
    const t = document.getElementById('t'); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const t0 = performance.now(); t.innerHTML = h; void t.scrollHeight; const layout = performance.now() - t0;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { layout: +layout.toFixed(1), secondFrame: +(performance.now() - t0).toFixed(1) };
  }, n, mode);
  await new Promise((r) => setTimeout(r, 200));
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  const items = nodes.filter((x) => x.role?.value === 'treeitem' && !x.ignored);
  const named = items.filter((x) => String(x.name?.value || '').includes('field_'));
  console.log(JSON.stringify({ test: 'cv-ax', n, mode, axOnDuringRender: ax, insertAndLayoutMs: res.layout, toSecondFrameMs: res.secondFrame, treeitemsInAxTree: items.length, treeitemsWithText: named.length, lastRowFindable: await p.evaluate((n) => window.find(`field_${n - 1}`), n) }));
  await p.close();
}
await b.close();
