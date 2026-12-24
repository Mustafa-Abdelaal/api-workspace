// Bundles fixture.jsx into dist/index.html (no lang on <html>: that is planted defect D31).
import { build } from 'esbuild';
import { writeFileSync, mkdirSync } from 'node:fs';
const here = new URL('.', import.meta.url).pathname;
const r = await build({ entryPoints: [here + 'fixture.jsx'], bundle: true, write: false, format: 'iife', minify: true,
  define: { 'process.env.NODE_ENV': '"production"' }, jsx: 'automatic', loader: { '.jsx': 'jsx' } });
const css = `
body{font:14px system-ui;background:#fff;color:#111;margin:16px}
section{margin:6px 0;padding:4px;border:1px solid #ddd}
.no-outline:focus,.no-outline:focus-visible{outline:none;box-shadow:none}
.faint-ring:focus-visible{outline:2px solid #e5e5e5;outline-offset:1px}
.flash{width:400px;height:300px;animation:flash .2s steps(1) infinite}
@keyframes flash{0%{background:#000}50%{background:#fff}}
.marquee-wrap{overflow:hidden;width:300px}.marquee{white-space:nowrap;animation:marquee 6s linear infinite}
@keyframes marquee{from{transform:translateX(100%)}to{transform:translateX(-100%)}}
.spinner{width:12px;height:12px;border:2px solid #999;border-top-color:transparent;border-radius:50%;animation:spin 1s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.hover-tip{display:none}.hover-tip-host:hover .hover-tip{display:inline}
.dot{display:inline-block;width:6px;height:6px;border-radius:3px;background:#ef4444}.dot.ok{background:#22c55e}
.tabshell{display:inline-flex;gap:4px;margin-right:8px}
[data-case="CLEAN-Dialog"] input{margin:4px}
`;
mkdirSync(here + 'dist', { recursive: true });
writeFileSync(here + 'dist/index.html', `<!doctype html><html><head><meta charset="utf-8"><title>U5 accessibility lab</title><style>${css}</style></head><body><div id="root"></div><script>${r.outputFiles[0].text}</script></body></html>`);
console.log('built', (r.outputFiles[0].text.length / 1024).toFixed(0) + ' KB');
