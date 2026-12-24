// Per-block content-visibility (50 rows per block) after a live text selection in the tree: does it slow down like per-row does?
import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const args = chromium.args.filter((a) => !a.startsWith('--enable-features') && !a.startsWith('--disable-features') && a !== '--single-process');
const b = await puppeteer.launch({ executablePath: await chromium.executablePath(), args, headless: true });
for (const [n, select] of [[20000, false], [20000, true], [50000, true]]) {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 });
  await p.setContent(`<style>#t{height:600px;overflow:auto}.r{display:flex;height:20px}.blk{content-visibility:auto;contain-intrinsic-size:auto 1000px}</style><div id=t role=tree></div>`);
  const fill = (n) => p.evaluate(async (n) => { const t = document.getElementById('t'); t.innerHTML = ''; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); let h = ''; for (let s = 0; s < n; s += 50) { h += '<div class=blk>'; for (let i = s; i < Math.min(n, s + 50); i++) h += `<div class=r role=treeitem><span>field_${i}</span><span>"v ${i}"</span></div>`; h += '</div>'; } const t0 = performance.now(); t.innerHTML = h; void t.scrollHeight; return +(performance.now() - t0).toFixed(1); }, n);
  await fill(5000);
  if (select) await p.evaluate(() => { const el = document.querySelectorAll('.r')[3]; const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); });
  console.log(JSON.stringify({ test: 'cv-block-after-select', rows: n, liveSelection: select, insertAndLayoutMs: await fill(n) }));
  await p.close();
}
await b.close();
