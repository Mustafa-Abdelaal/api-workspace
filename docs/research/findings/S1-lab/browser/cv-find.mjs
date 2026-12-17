// Does a find-in-page match (window.find) left in the page make the next per-row content-visibility render slow?
import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const args = chromium.args.filter((a) => !a.startsWith('--enable-features') && !a.startsWith('--disable-features') && a !== '--single-process');
const b = await puppeteer.launch({ executablePath: await chromium.executablePath(), args, headless: true });
for (const step of (process.argv[2] || 'plain,after-find').split(',')) {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 });
  await p.setContent(`<style>#t{height:600px;overflow:auto}.r{display:flex;height:20px;content-visibility:auto;contain-intrinsic-size:auto 24px}</style><div id=t role=tree></div>`);
  const fill = (n) => p.evaluate(async (n) => { const t = document.getElementById('t'); t.innerHTML = ''; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); let h = ''; for (let i = 0; i < n; i++) h += `<div class=r role=treeitem><span>field_${i}</span><span>"v ${i}"</span></div>`; const t0 = performance.now(); t.innerHTML = h; void t.scrollHeight; return +(performance.now() - t0).toFixed(1); }, n);
  await fill(5000);
  if (step.includes('find')) await p.evaluate(() => window.find('field_4999'));
  if (step.includes('ax')) await p.accessibility.snapshot();
  if (step.includes('select')) await p.evaluate(() => { const el = document.querySelectorAll('.r')[3]; const r = document.createRange(); r.selectNodeContents(el); getSelection().removeAllRanges(); getSelection().addRange(r); });
  if (step.includes('clear')) await p.evaluate(() => getSelection().removeAllRanges());
  console.log(JSON.stringify({ test: 'cv-row-after', step, rows: 20000, insertAndLayoutMs: await fill(20000) }));
  await p.close();
}
await b.close();
