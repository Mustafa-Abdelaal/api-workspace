// A stand-in for Postboy's workspace: the app root (#root > div), a top bar, a sidebar of 400
// tree rows with hover actions, a request editor with 60 key/value rows, and a response body of
// 400 highlighted JSON lines. About 6,000 elements, so layout and paint cost something.
export function buildWorkspace({ rows = 400, reveal = 'width' } = {}) {
  const css = document.createElement('style')
  css.textContent = `
  html,body{margin:0;height:100%;font:13px system-ui,sans-serif;background:#fcfaf7;color:#1c140d}
  html.dark body{background:#16181d;color:#f5f5f5}
  #root,#root>div{height:100%}
  .app{display:grid;grid-template-rows:40px 1fr;grid-template-columns:300px 1fr 1fr;height:100%}
  .top{grid-column:1/-1;display:flex;gap:8px;align-items:center;padding:0 10px;border-bottom:1px solid #c9b8a0}
  .btn{border:1px solid #c9b8a0;border-radius:8px;padding:4px 10px;transition:all .15s}
  .side{overflow:auto;border-right:1px solid #c9b8a0;container-type:inline-size}
  .row{display:flex;align-items:center;gap:6px;height:26px;padding:0 6px;position:relative}
  .row .name{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .row .m{font:600 10px monospace;color:#15803d;width:34px}
  .acts{display:flex;gap:2px;overflow:hidden;border-radius:6px;background:#eadbc8;flex-shrink:0}
  .acts i{display:inline-block;width:22px;height:20px;border-radius:4px;background:#d9c4a8}
  /* A: today's reveal, width 0 -> 106px (EndpointRow/FolderRow) */
  .rw-width .acts{width:0;transition:width .15s}
  .rw-width .row.hover .acts{width:106px}
  /* B: overlay reveal, opacity + transform only, no layout */
  .rw-overlay .acts{position:absolute;right:6px;top:3px;opacity:0;transform:translateX(8px);transition:opacity .15s,transform .15s;pointer-events:none}
  .rw-overlay .row.hover .acts{opacity:1;transform:none;pointer-events:auto}
  /* C: clip reveal, clip-path inset (composited in Chromium since 2026, repaint elsewhere) */
  .rw-clip .acts{position:absolute;right:6px;top:3px;clip-path:inset(0 0 0 100%);transition:clip-path .15s}
  .rw-clip .row.hover .acts{clip-path:inset(0 0 0 0)}
  .edit{overflow:auto;padding:8px;border-right:1px solid #c9b8a0}
  .kv{display:grid;grid-template-columns:20px 1fr 1fr;gap:4px;margin-bottom:3px}
  .kv span{border:1px solid #e5d7c3;border-radius:6px;padding:3px 6px}
  .resp{overflow:auto;padding:8px;font:12px monospace;white-space:pre}
  .k{color:#9a3412}.s{color:#15803d}.n{color:#1d4ed8}
  `
  document.head.appendChild(css)
  const root = document.getElementById('root') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'root' }))
  const app = document.createElement('div')
  app.className = `app rw-${reveal}`
  let h = '<div class="top">'
  for (let i = 0; i < 12; i++) h += `<span class="btn" data-slot="button">Button ${i}</span>`
  h += '</div><div class="side">'
  for (let i = 0; i < rows; i++) h += `<div class="row"><span class="m">GET</span><span class="name">/api/v1/tenants/{tenant}/orders/${i}/items</span><span class="acts"><i></i><i></i><i></i><i></i></span></div>`
  h += '</div><div class="edit">'
  for (let i = 0; i < 60; i++) h += `<div class="kv"><span>✓</span><span class="border rounded-md">key_${i}</span><span class="border rounded-md">value ${i}</span></div>`
  h += '</div><div class="resp" data-sakuga-protected>'
  for (let i = 0; i < 400; i++) h += `<div>  <span class="k">"field_${i}"</span>: <span class="${i % 3 ? 's' : 'n'}">${i % 3 ? '"value number ' + i + '"' : i * 7}</span>,</div>`
  h += '</div>'
  app.innerHTML = h
  root.appendChild(app)
  return app
}
