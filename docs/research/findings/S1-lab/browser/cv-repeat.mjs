// Same page, per-row content-visibility, re-render several times: does a re-render after scrolling get slow?
import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const args = chromium.args.filter((a) => !a.startsWith('--enable-features') && !a.startsWith('--disable-features') && a !== '--single-process');
const b = await puppeteer.launch({ executablePath: await chromium.executablePath(), args, headless: true });
for (const scroll of [false, true]) {
  const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 });
  await p.setContent(`<style>#t{height:600px;overflow:auto}.r{display:flex;height:20px;content-visibility:auto;contain-intrinsic-size:auto 24px}</style><div id=t role=tree></div>`);
  for (let i = 0; i < 4; i++) {
    const ms = await p.evaluate(async (scroll) => {
      const t = document.getElementById('t'); t.innerHTML = ''; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      let h = ''; for (let i = 0; i < 20000; i++) h += `<div class=r role=treeitem><span>field_${i}</span><span>"v ${i}"</span></div>`;
      const t0 = performance.now(); t.innerHTML = h; void t.scrollHeight; const ms = performance.now() - t0;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      if (scroll) { t.scrollTop = t.scrollHeight; await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); }
      return +ms.toFixed(1);
    }, scroll);
    console.log(JSON.stringify({ test: 'cv-row-repeat', scrolledToEndBetweenRenders: scroll, render: i + 1, rows: 20000, insertAndLayoutMs: ms }));
  }
  await p.close();
}
await b.close();
