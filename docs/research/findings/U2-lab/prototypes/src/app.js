// U2 prototype: the three candidate designs for Postboy's response tree, plus a replica of today's tree.
// URL parameters: design=NOW|A|B|C, theme=light|dark, top=<path of first row>, focus=<path>, peek=<path>, expand=<row of the table>
// It works on the 50-order fixture with six planted contract problems (fixtures/orders-50-drift.json).
// Lab sketch, not product code: inline styles and plain DOM are used here only to keep it one file.
const q = new URLSearchParams(location.search)
const DESIGN = (q.get('design') || 'A').toUpperCase()
const THEME = q.get('theme') || 'light'
document.documentElement.classList.toggle('dark', THEME === 'dark')
document.body.classList.add('design-' + DESIGN)
const OVERLAY = DESIGN === 'B' || DESIGN === 'C'
const STICKY = DESIGN === 'A' || DESIGN === 'B'
const ROW = 19, PAD = 4, STEP = 17

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v)
const ident = /^[A-Za-z_$][\w$]*$/
const childPath = (p, k) => (typeof k === 'number' ? `${p}[${k}]` : ident.test(k) ? `${p}.${k}` : `${p}[${JSON.stringify(k)}]`)

// ---- contract check: what the drift validator would need to give the tree (path -> problem) ----
const issues = new Map(), ghosts = new Map()
const add = (m, p, v) => (m.get(p) ?? m.set(p, []).get(p)).push(v)
function checkObj(obj, res, path) {
  const fields = CONTRACT[res]
  if (!fields) return
  const names = new Set(fields.map((f) => f.name))
  for (const f of fields) {
    const p = childPath(path, f.name)
    if (!(f.name in obj)) { if (f.required) add(ghosts, path, { key: f.name, type: f.type, res }); continue }
    const v = obj[f.name], t = typeOf(v)
    if (v === null) { if (!f.nullable) add(issues, p, { kind: 'null', text: '∅ null, contract says not nullable' }); continue }
    const want = f.type === 'enum' ? 'string' : f.type === 'integer' ? 'number' : f.type
    if (t !== want || (f.type === 'integer' && !Number.isInteger(v))) add(issues, p, { kind: 'type', text: `≠ ${t}, contract says ${f.type}` })
    else if (f.type === 'enum' && !f.enum_values.includes(v)) add(issues, p, { kind: 'enum', text: `∉ not an allowed ${f.name}` })
    else if (f.resource && t === 'object') checkObj(v, f.resource, p)
    else if (f.resource && t === 'array') v.forEach((it, i) => typeOf(it) === 'object' && checkObj(it, f.resource, childPath(p, i)))
  }
  for (const k of Object.keys(obj)) if (!names.has(k)) add(issues, childPath(path, k), { kind: 'extra', text: '+ not in contract' })
}
if (OVERLAY) FIXTURE.data.forEach((o, i) => checkObj(o, 'Order', `$.data[${i}]`))
const ISSUE_TOTAL = [...issues.values(), ...ghosts.values()].reduce((n, a) => n + a.length, 0)

// ---- flat row model: one array of rows, containers know where they close ----
const rows = [], byPath = new Map()
function flat(v, key, depth, parent, path, last) {
  const t = typeOf(v), i = rows.length
  if (t === 'object' || t === 'array') {
    const keys = t === 'array' ? v.map((_, j) => j) : Object.keys(v)
    const g = OVERLAY && t === 'object' ? ghosts.get(path) ?? [] : []
    const r = { i, depth, key, parent, path, last, kind: t === 'array' ? 'arr' : 'obj', count: keys.length, value: v, bad: 0 }
    rows.push(r); byPath.set(path, r)
    // a missing field is drawn as a ghost row where the contract puts it, after the nearest field that is present
    const seq = keys.map((k) => ({ k }))
    for (const x of g) { const order = CONTRACT[x.res].map((f) => f.name), before = order.slice(0, order.indexOf(x.key)); let at = 0; seq.forEach((e, j) => { if (e.k !== undefined && before.includes(e.k)) at = j + 1 }); seq.splice(at, 0, { ghost: x }) }
    seq.forEach((e, j) => {
      const last = j === seq.length - 1
      if (e.ghost) { const gr = { i: rows.length, depth: depth + 1, key: e.ghost.key, parent: i, path: childPath(path, e.ghost.key), kind: 'ghost', type: e.ghost.type, last, bad: 0 }; rows.push(gr); byPath.set(gr.path, gr) }
      else flat(v[e.k], e.k, depth + 1, i, childPath(path, e.k), last)
    })
    r.close = rows.length
    rows.push({ i: rows.length, depth, parent: i, kind: 'close', open: i, last, path })
  } else { const r = { i, depth, key, parent, path, last, kind: 'leaf', value: v, bad: 0 }; rows.push(r); byPath.set(path, r) }
}
flat(FIXTURE, null, 0, -1, '$', true)
for (const r of rows) if (r.kind === 'ghost' || issues.has(r.path)) for (let p = r.parent; p >= 0; p = rows[p].parent) rows[p].bad++

// ---- open state ----
const open = new Uint8Array(rows.length)
const isBox = (r) => r.kind === 'obj' || r.kind === 'arr'
const foldTo = (n) => { for (const r of rows) if (isBox(r)) open[r.i] = r.depth < n ? 1 : 0 }
const openSub = (r) => { for (let i = r.i; i <= r.close; i++) if (isBox(rows[i])) open[i] = 1 }
const openPath = (path) => { const r = byPath.get(path); if (!r) return; for (let p = r.i; p >= 0; p = rows[p].parent) if (isBox(rows[p])) open[p] = 1 }
if (DESIGN === 'NOW') foldTo(99) // today: bodies under 100 KB open fully (ResponseBodyView OPEN_ALL_LIMIT_BYTES)
else if (DESIGN === 'A') { foldTo(2); openSub(byPath.get('$.data[17]')) }
else if (DESIGN === 'B') { foldTo(2); for (const p of ['$.data[3]', '$.data[7]']) open[byPath.get(p).i] = 1 }
else { foldTo(1); open[byPath.get('$.data').i] = 1 }
for (const p of (q.get('open') || '').split(',').filter(Boolean)) openPath(p)

let vis = [], pos = new Int32Array(rows.length).fill(-1)
function computeVisible() {
  vis = []; pos.fill(-1)
  for (let i = 0; i < rows.length;) {
    const r = rows[i]; pos[i] = vis.length; vis.push(r)
    if (isBox(r) && !open[i]) i = r.close + 1
    else if (DESIGN === 'C' && r.path === '$.data' && tableMode) { pos[r.close] = vis.length; vis.push({ kind: 'table', i: -1, depth: 1 }); vis.push(rows[r.close]); i = r.close + 1 }
    else i++
  }
}

// ---- row painting ----
function fmt(v, bare) {
  if (v === null) return '<span class="z">null</span>'
  if (typeof v === 'string') return bare ? `<span class="s">${esc(v)}</span>` : `<span class="s">"${esc(v.length > 90 ? v.slice(0, 90) + '…' : v)}"</span>`
  if (typeof v === 'number') return `<span class="n">${v}</span>`
  return `<span class="b">${v}</span>`
}
const guides = (n) => { let s = ''; for (let d = 0; d < n; d++) s += `<span class="g" data-d="${d}" style="left:${12 + d * STEP}px;--dc:var(--d${d % 6})"></span>`; return s }
const keyHtml = (r) => (r.key == null || typeof r.key === 'number' ? '' : `<span class="k">"${esc(r.key)}"</span><span class="p">: </span>`)
const comma = (r) => (r.last ? '' : '<span class="p">,</span>')
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`
function rowHtml(r, sticky) {
  const left = `style="padding-left:${24 + r.depth * STEP}px"`
  const chev = isBox(r) ? `<span class="chev" data-t="${r.i}" style="left:${4 + r.depth * STEP}px">${open[r.i] ? '▾' : '▸'}</span>` : ''
  let body = '', cls = 'row'
  if (r.kind === 'leaf') {
    const iss = issues.get(r.path)
    if (iss) { cls += iss[0].kind === 'extra' ? ' extra' : ''; body = keyHtml(r) + `<span class="${iss[0].kind === 'extra' ? '' : 'val-bad'}">${fmt(r.value)}</span>` + comma(r) + iss.map((x) => `<span class="iss ${x.kind === 'extra' ? 'info' : ''}">${esc(x.text)}</span>`).join('') }
    else body = keyHtml(r) + fmt(r.value) + comma(r)
  } else if (r.kind === 'ghost') { cls += ' ghost'; body = keyHtml(r) + `<span class="iss">✕ missing, contract says required ${esc(r.type)}</span>` }
  else if (r.kind === 'close') body = `<span class="p">${rows[r.open].kind === 'arr' ? ']' : '}'}</span>` + comma(r)
  else {
    const [o, c] = r.kind === 'arr' ? ['[', ']'] : ['{', '}']
    const idx = sticky && typeof r.key === 'number' ? `<span class="crumb-idx">[${r.key}]</span> ` : ''
    const extraIss = issues.get(r.path)?.filter((x) => x.kind === 'extra') ?? []
    if (sticky || open[r.i]) body = idx + keyHtml(r) + `<span class="p">${o}</span>`
    else {
      body = keyHtml(r) + `<span class="fold" data-t="${r.i}">${o}…${c}</span>`
      if (DESIGN !== 'NOW') body += `<span class="cnt" title="${plural(r.count, r.kind === 'arr' ? 'item' : 'field')}">${r.count}</span>`
      body += comma(r)
      if (OVERLAY && r.bad) body += `<span class="iss">${plural(r.bad, 'contract problem')} inside</span>`
    }
    body += extraIss.map((x) => `<span class="iss info">${esc(x.text)}</span>`).join('')
  }
  return `<div class="${cls}" data-i="${r.i}" ${left}>${guides(r.depth)}${chev}${body}</div>`
}

// ---- table-first view for arrays of objects (design C) ----
let tableMode = DESIGN === 'C', expanded = new Set((q.get('expand') || '').split(',').filter(Boolean).map(Number))
function cellHtml(v, path, field) {
  const iss = issues.get(path)
  const bad = iss && iss[0].kind !== 'extra'
  let inner
  if (v === undefined) return field?.required ? '<td class="miss" title="Missing, contract says required">✕ missing</td>' : '<td class="z"></td>'
  const t = typeOf(v)
  if (t === 'object') { const pv = Object.entries(v).find(([k, x]) => typeof x === 'string' && k !== 'id'); const nb = byPath.get(path)?.bad; inner = `<span class="ch">{${Object.keys(v).length}}</span> ${pv ? esc(pv[1]) : ''}${nb ? ` <span class="iss">✕ ${nb}</span>` : ''}` }
  else if (t === 'array') { const nb = byPath.get(path)?.bad; inner = `<span class="ch">[${v.length}]</span> ${esc(v.map((x) => (typeof x === 'object' && x ? x.name ?? x.id ?? '' : x)).join(', '))}${nb ? ` <span class="iss">✕ ${nb}</span>` : ''}` }
  else inner = (bad ? `<span class="iss">${esc(iss[0].text.split(',')[0])}</span> ` : '') + fmt(v, true)
  return `<td class="${t === 'number' ? 'num' : ''} ${bad ? 'bad' : ''}" data-p="${esc(path)}" title="${bad ? esc(iss[0].text) : ''}">${inner}</td>`
}
function tableHtml(arr, basePath, resource, nested) {
  const fields = CONTRACT[resource] ?? [], fmap = new Map(fields.map((f) => [f.name, f]))
  const cols = []
  for (const f of fields) cols.push(f.name)
  for (const o of arr) for (const k of Object.keys(o)) if (!cols.includes(k)) cols.push(k)
  const head = `<tr><th class="rn">#</th>${cols.map((c) => { const f = fmap.get(c); return f ? `<th>${esc(c)}<span class="ty">${f.type}${f.nullable ? '?' : ''}</span></th>` : `<th class="extra">+ ${esc(c)}<span class="ty">not in contract</span></th>` }).join('')}</tr>`
  const body = arr.map((o, i) => {
    const p = `${basePath}[${i}]`, r = byPath.get(p)
    let tr = `<tr data-r="${i}" class="${!nested && expanded.has(i) ? 'open' : ''}"><td class="rn">${!nested ? `<span class="chev-t">${expanded.has(i) ? '▾' : '▸'}</span> ` : ''}${i}${r?.bad ? ' <span class="iss">✕</span>' : ''}</td>${cols.map((c) => cellHtml(o[c], childPath(p, c), fmap.get(c))).join('')}</tr>`
    if (!nested && expanded.has(i)) {
      const subs = cols.filter((c) => typeOf(o[c]) === 'array' && typeOf(o[c][0]) === 'object').map((c) => `<div class="p" style="margin:2px 0">${esc(c)}</div>` + tableHtml(o[c], childPath(p, c), fmap.get(c)?.resource, true))
      const objs = cols.filter((c) => typeOf(o[c]) === 'object').map((c) => `<div style="display:inline-block;vertical-align:top;margin:0 24px 4px 0"><div class="p">${esc(c)}</div>${Object.entries(o[c]).map(([k, x]) => `<div><span class="k">${esc(k)}</span><span class="p">: </span>${typeOf(x) === 'object' ? `<span class="ch">{${Object.keys(x).length}}</span>` : fmt(x)}${issues.get(childPath(childPath(p, c), k)) ? ` <span class="iss">${esc(issues.get(childPath(childPath(p, c), k))[0].text)}</span>` : ''}</div>`).join('')}</div>`)
      tr += `<tr class="sub"><td colspan="${cols.length + 1}">${objs.join('')}${subs.join('')}</td></tr>`
    }
    return tr
  }).join('')
  return `<table>${head}${body}</table>`
}

// ---- page ----
const kb = (new TextEncoder().encode(JSON.stringify(FIXTURE)).length / 1024).toFixed(1)
const foldBtns = DESIGN === 'A' || DESIGN === 'B' ? `<span class="lbl">Fold to</span><span class="seg" id="lv">${['1', '2', '3', 'All'].map((x) => `<button data-l="${x}" class="${x === '2' ? 'on' : ''}">${x}</button>`).join('')}</span>` : ''
const viewSeg = DESIGN === 'C' ? '<span class="seg"><button>Tree</button><button class="on">Table</button></span>' : ''
const contractChip = OVERLAY ? `<span class="chip bad" title="Checked against the Order contract">Order contract: ${plural(ISSUE_TOTAL, 'problem')}</span>` : ''
document.body.innerHTML = `<div class="pane">
  <div class="bar"><span class="ok">200 OK</span><span class="meta">${kb} KB · 312 ms</span>${contractChip}<span class="spacer"></span>${foldBtns}${viewSeg}<span class="seg"><button class="on">Pretty</button><button>Raw</button></span><input class="search" placeholder="Search response"></div>
  <div class="body">${DESIGN === 'B' ? '<div class="rail" id="rail"></div>' : ''}<div class="scroll" id="sc"><div id="stk" style="position:sticky;top:0;height:0;z-index:3"><div class="sticky" id="stkin"></div></div><div class="rows" id="rows"></div></div></div>
  ${DESIGN === 'NOW' ? '' : '<div class="path" id="path"></div>'}
</div>`
const sc = document.getElementById('sc'), rowsEl = document.getElementById('rows'), stkin = document.getElementById('stkin')
let focusPath = q.get('focus')

function paint() {
  computeVisible()
  rowsEl.innerHTML = vis.map((r) => (r.kind === 'table' ? `<div class="tblwrap" id="tbl">${tableHtml(FIXTURE.data, '$.data', 'Order', false)}</div>` : rowHtml(r))).join('')
  const dataRow = rowsEl.querySelector(`[data-i="${byPath.get('$.data').i}"]`)
  if (DESIGN === 'C' && dataRow) dataRow.insertAdjacentHTML('beforeend', `<span class="hint">${FIXTURE.data.length} orders shown as a table, one row per order</span>`)
  if (focusPath) rowsEl.querySelector(`[data-i="${byPath.get(focusPath)?.i}"]`)?.classList.add('focus')
  paintRail(); onScroll()
}
const topIndex = () => Math.max(0, Math.floor((sc.scrollTop - PAD) / ROW))
function ancestors(r) { const a = []; for (let p = r.kind === 'close' ? rows[r.open].parent : r.parent; p > 0; p = rows[p].parent) a.unshift(rows[p]); return a }
function onScroll() {
  if (STICKY) {
    let n = 0, chain = []
    for (let k = 0; k < 6; k++) {
      const r = vis[Math.min(vis.length - 1, topIndex() + n)]
      chain = r ? ancestors(r).filter((a) => pos[a.i] < topIndex() + n) : []
      if (Math.min(chain.length, 5) === n) break
      n = Math.min(chain.length, 5)
    }
    stkin.innerHTML = chain.slice(-5).map((a) => rowHtml(a, true)).join('')
  }
  paintPath(); markRail()
}
function segsOf(path) { return path === '$' ? ['$'] : ['$', ...path.slice(1).match(/\.[^.[]+|\[[^\]]+\]/g).map((s) => (s[0] === '.' ? s.slice(1) : s))] }
function paintPath() {
  const el = document.getElementById('path'); if (!el) return
  const r = (focusPath && byPath.get(focusPath)) || vis[topIndex()] || rows[0]
  const path = r.kind === 'close' ? rows[r.open].path : r.path
  const segs = segsOf(path), t = r.kind === 'leaf' ? typeOf(r.value) : r.kind === 'arr' ? 'array' : r.kind === 'obj' ? 'object' : ''
  el.innerHTML = segs.map((s) => `<span class="seg-p">${esc(s)}</span>`).join('<span class="sep">›</span>') + `<span class="hint">${t}</span><span class="copy" title="Copies ${esc(path)}">⧉ Copy path</span>`
}

// ---- outline rail (design B) ----
function paintRail() {
  const el = document.getElementById('rail'); if (!el) return
  el.innerHTML = `<div class="h">data · ${FIXTURE.data.length} orders</div>` + FIXTURE.data.map((o, i) => { const r = byPath.get(`$.data[${i}]`); return `<div class="it" data-p="$.data[${i}]"><span class="tx">[${i}] <b>${esc(o.number)}</b> ${esc(o.status ?? '')}</span>${r.bad ? `<span class="x">✕ ${r.bad}</span>` : ''}</div>` }).join('') + '<div class="h">other keys</div><div class="it" data-p="$.links"><b>links</b></div><div class="it" data-p="$.meta"><b>meta</b></div>'
}
function markRail() {
  const el = document.getElementById('rail'); if (!el) return
  const r = vis[topIndex() + 1] || rows[0]
  const m = (r.path ?? rows[r.open]?.path ?? '').match(/^\$\.(data\[\d+\]|links|meta)/)
  el.querySelectorAll('.it').forEach((it) => it.classList.toggle('cur', !!m && it.dataset.p === '$.' + m[1]))
}

// ---- interactions ----
function jumpTo(path) { openPath(path); paint(); const r = byPath.get(path); sc.scrollTop = PAD + pos[r.i] * ROW - (STICKY ? ancestors(r).length * ROW : 0) }
sc.addEventListener('scroll', onScroll)
document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-t]'); if (t) { const i = +t.dataset.t; open[i] ^= 1; paint(); return }
  const lv = e.target.closest('[data-l]'); if (lv) { foldTo(lv.dataset.l === 'All' ? 99 : +lv.dataset.l); document.querySelectorAll('#lv button').forEach((b) => b.classList.toggle('on', b === lv)); paint(); return }
  const it = e.target.closest('.rail .it'); if (it) return jumpTo(it.dataset.p)
  const sr = e.target.closest('.sticky .row'); if (sr) return jumpTo(rows[+sr.dataset.i].path)
  const tr = e.target.closest('tr[data-r]'); if (tr && !tr.closest('tr.sub')) { const i = +tr.dataset.r; expanded.has(i) ? expanded.delete(i) : expanded.add(i); paint(); return }
  const row = e.target.closest('.rows .row'); if (row) { focusPath = rows[+row.dataset.i].path; rowsEl.querySelectorAll('.focus').forEach((x) => x.classList.remove('focus')); row.classList.add('focus'); paintPath() }
})
// parent chain highlight: the guides of every ancestor light up, the nearest one strongest
let lit = []
function lightChain(r) {
  lit.forEach((g) => g.classList.remove('on', 'on1')); lit = []
  if (DESIGN === 'NOW' || DESIGN === 'C') return
  const anc = ancestors(r)
  anc.forEach((a, k) => {
    for (let p = pos[a.i] + 1; p <= pos[a.close] && p < vis.length; p++) {
      const g = rowsEl.children[p]?.querySelector(`.g[data-d="${a.depth}"]`)
      if (g) { g.classList.add(k === anc.length - 1 ? 'on1' : 'on'); lit.push(g) }
    }
  })
}
rowsEl.addEventListener('mouseover', (e) => { const row = e.target.closest('.row'); if (row) lightChain(rows[+row.dataset.i]) })
document.addEventListener('mouseover', (e) => { const td = e.target.closest('td[data-p]'); if (td) { focusPath = td.dataset.p; paintPath() } })
// peek a folded node without opening it (design B)
let peekTimer
function showPeek(r, anchor) {
  document.querySelector('.peek')?.remove()
  const lines = JSON.stringify(r.value, null, 2).split('\n'), shown = lines.slice(0, 12).join('\n') + (lines.length > 12 ? `\n  … ${lines.length - 12} more lines` : '')
  const box = document.createElement('div'); box.className = 'peek'
  box.innerHTML = `<div class="t">${esc(r.path)}${r.bad ? ` · ${plural(r.bad, 'contract problem')}` : ''}</div>${esc(shown)}`
  const a = anchor.getBoundingClientRect(), s = sc.getBoundingClientRect()
  box.style.left = a.right - s.left + sc.scrollLeft + 12 + 'px'; box.style.top = a.top - s.top + sc.scrollTop + 'px'
  rowsEl.appendChild(box)
}
if (DESIGN === 'B') {
  rowsEl.addEventListener('mouseover', (e) => { const f = e.target.closest('.fold'); clearTimeout(peekTimer); if (!f) return; peekTimer = setTimeout(() => showPeek(rows[+f.dataset.t], f), 450) })
  rowsEl.addEventListener('mouseout', (e) => { if (e.target.closest('.fold')) { clearTimeout(peekTimer); document.querySelector('.peek')?.remove() } })
}

paint()
document.fonts.ready.then(() => {
  const top = q.get('top')
  if (top && byPath.get(top)) sc.scrollTop = PAD + pos[byPath.get(top).i] * ROW
  onScroll()
  if (focusPath && byPath.get(focusPath)) lightChain(byPath.get(focusPath))
  const pk = q.get('peek'); if (pk && byPath.get(pk)) showPeek(byPath.get(pk), rowsEl.querySelector(`[data-i="${byPath.get(pk).i}"]`).lastElementChild)
  document.body.dataset.ready = '1'
})
