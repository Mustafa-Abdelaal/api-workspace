// Per-row content-visibility: does the cost grow faster than the row count, and does the 'auto' keyword matter?
import puppeteer from 'puppeteer-core'; import chromium from '@sparticuz/chromium';
const args = chromium.args.filter((a) => !a.startsWith('--enable-features') && !a.startsWith('--disable-features') && a !== '--single-process');
const b = await puppeteer.launch({ executablePath: await chromium.executablePath(), args, headless: true });
const p = await b.newPage(); await p.setViewport({ width: 1280, height: 800 });
for (const [label, css] of [['row cis auto 24px', 'content-visibility:auto;contain-intrinsic-size:auto 24px'], ['row cis 24px', 'content-visibility:auto;contain-intrinsic-size:24px'], ['none', '']]) {
  for (const n of [2500, 5000, 10000, 20000]) {
    const ms = await p.evaluate(async (n, css) => {
      document.body.innerHTML = `<style>#t{height:600px;overflow:auto}.r{display:flex;gap:6px;height:20px;${css}}</style><div id=t role=tree></div>`;
      const t = document.getElementById('t'); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      let h = ''; for (let i = 0; i < n; i++) h += `<div class=r role=treeitem><span>›</span><span>field_${i}</span><span>:</span><span>"value ${i}"</span></div>`;
      const t0 = performance.now(); t.innerHTML = h; void t.scrollHeight; return +(performance.now() - t0).toFixed(1);
    }, n, css);
    console.log(JSON.stringify({ test: 'cv-row-variant', variant: label, n, insertAndLayoutMs: ms }));
  }
}
// Accessibility of off-screen rows in row mode: is the first row's text still named after scrolling to the end?
await p.evaluate(() => { document.body.innerHTML = `<style>#t{height:600px;overflow:auto}.r{height:20px;content-visibility:auto;contain-intrinsic-size:auto 24px}</style><div id=t role=tree aria-label=x>${Array.from({ length: 2000 }, (_, i) => `<div class=r role=treeitem>field_${i}</div>`).join('')}</div>`; document.getElementById('t').scrollTop = 1e9; });
await new Promise((r) => setTimeout(r, 300));
const cdp = await p.createCDPSession(); const { nodes } = await cdp.send('Accessibility.getFullAXTree');
const named = nodes.filter((x) => x.role?.value === 'treeitem' && !x.ignored && String(x.name?.value || '').startsWith('field_'));
console.log(JSON.stringify({ test: 'cv-row-a11y', rows: 2000, treeitemsWithName: named.length, firstRowNamed: named.some((x) => x.name.value === 'field_0') }));
await b.close();
