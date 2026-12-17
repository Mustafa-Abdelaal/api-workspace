// U2 lab benchmark: Postboy's response tree today (a replica of JsonTreeNode's DOM and state model)
// against a flattened, virtualized tree. Built with esbuild into bundle.js; driven by run-bench.mjs.
import { createContext, useContext, useEffect, useState, useSyncExternalStore, useCallback, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { useVirtualizer } from '@tanstack/react-virtual'

// ---------- Replica of today's tree (features/request/components/JsonTreeNode.tsx, 2026-12-17) ----------
// Same structure: one component per node, useState per row (expanded, hovered, focused, pinned),
// a focus-store subscription per row, nested child <div>s with a left border as the guide,
// leaf rows with content-visibility:auto. Row actions are not mounted (they mount only on hover/focus).
const FocusCtx = createContext(null)
function createFocusStore() { let id = ''; const ls = new Set(); return { get: () => id, set: (n) => { if (n !== id) { id = n; ls.forEach((l) => l()) } }, subscribe: (l) => { ls.add(l); return () => ls.delete(l) } } }
function useRow(id) {
  const [, setH] = useState(false); const [, setF] = useState(false); const [, setP] = useState(false)
  const store = useContext(FocusCtx)
  const sub = useCallback((l) => store.subscribe(l), [store])
  const tab = useSyncExternalStore(sub, () => store.get() === id)
  return { role: 'treeitem', tabIndex: tab ? 0 : -1, 'data-row-id': id, onMouseEnter: () => setH(true), onMouseLeave: () => setH(false), onFocus: () => { setF(true); store.set(id) }, onBlur: () => setF(false), _p: setP }
}
function Leaf({ value }) {
  if (value === null) return <span className="v-null">null</span>
  if (typeof value === 'string') return <span className="v-str"><span aria-hidden="true">"</span>{value}<span aria-hidden="true">"</span></span>
  if (typeof value === 'number') return <span className="v-num">{String(value)}</span>
  return <span className="v-bool">{String(value)}</span>
}
function Node({ value, keyName, depth = 0, path = '', last = true, openDepth, token, target }) {
  const { _p, ...rowProps } = useRow(path)
  const isC = value !== null && typeof value === 'object'
  const [exp, setExp] = useState(() => (token !== undefined ? target : depth < openDepth))
  useEffect(() => { if (token !== undefined) setExp(target) }, [token])
  const key = keyName !== undefined && <span className="k"><span aria-hidden="true">"</span>{keyName}<span aria-hidden="true">"</span>:</span>
  if (!isC) return <div className="row leaf" {...rowProps}><span className="gut" />{key}<span className="val"><Leaf value={value} />{!last && <span className="m">,</span>}</span></div>
  const arr = Array.isArray(value)
  const entries = arr ? value.map((v, i) => [undefined, `${path}[${i}]`, v]) : Object.entries(value).map(([k, v]) => [k, path ? `${path}.${k}` : k, v])
  const empty = entries.length === 0
  return <div>
    <div className="row" {...rowProps} aria-expanded={empty ? undefined : exp}>
      {empty ? <span className="gut" /> : <button className="gut" tabIndex={-1} onClick={() => setExp(!exp)}>{exp ? '▾' : '▸'}</button>}
      {key}<span className="m">{empty ? (arr ? '[]' : '{}') : exp ? (arr ? '[' : '{') : (arr ? '[…]' : '{…}')}</span>
    </div>
    {exp && !empty && <div className="kids">{entries.map(([k, p, v], i) => <Node key={p} value={v} keyName={k} depth={depth + 1} path={p} last={i === entries.length - 1} openDepth={openDepth} token={token} target={target} />)}</div>}
    {exp && !empty && <div className="row"><span className="gut" /><span className="m">{arr ? ']' : '}'}{!last && ','}</span></div>}
  </div>
}
function NestedTree({ value, openDepth, api }) {
  const [store] = useState(createFocusStore)
  const [all, setAll] = useState({ token: undefined, target: true })
  api.expandAll = (t) => setAll((s) => ({ token: (s.token ?? 0) + 1, target: t }))
  return <FocusCtx.Provider value={store}><div className="scroll" role="tree"><Node value={value} openDepth={openDepth} token={all.token} target={all.target} /></div></FocusCtx.Provider>
}

// ---------- Flattened tree + virtual list ----------
// One pass turns the parsed value into rows: depth, key, kind, value, parent row, closing row.
// Folding hides a range; only the rows in view are in the DOM (TanStack Virtual, fixed 19px rows).
// Ancestors of any row come from `parent`, so a sticky path header or breadcrumb is a loop, not a DOM query.
export function flatten(root) {
  const rows = []
  const walk = (v, key, depth, parent, path, last) => {
    const i = rows.length
    const isC = v !== null && typeof v === 'object'
    const r = { depth, key, parent, path, last, kind: isC ? (Array.isArray(v) ? 'arr' : 'obj') : 'leaf', value: isC ? undefined : v, count: 0, close: -1 }
    rows.push(r)
    if (isC) {
      const arr = Array.isArray(v); const ents = arr ? v.map((x, j) => [undefined, x, `${path}[${j}]`]) : Object.entries(v).map(([k, x]) => [k, x, path ? `${path}.${k}` : k])
      r.count = ents.length
      ents.forEach(([k, x, p], j) => walk(x, k, depth + 1, i, p, j === ents.length - 1))
      if (ents.length) { r.close = rows.length; rows.push({ depth, kind: 'close', parent: i, closeOf: i, last }) }
    }
  }
  walk(root, undefined, 0, -1, '', true)
  return rows
}
function visibleRows(rows, open) {
  const out = []
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i]; out.push(i)
    if ((r.kind === 'obj' || r.kind === 'arr') && r.count && !open[i]) i = r.close // skip children and the closing row
  }
  return out
}
function FlatRow({ r, i, open, toggle }) {
  const guides = []
  for (let d = 0; d < r.depth; d++) guides.push(<span key={d} className="g" style={{ left: 12 + d * 17 }} />)
  const pad = { paddingLeft: r.depth * 17 }
  if (r.kind === 'close') { const o = r.closeOf; return <div className="row" style={pad}>{guides}<span className="gut" /><span className="m">{open.rowsKind[o] === 'arr' ? ']' : '}'}{!r.last && ','}</span></div> }
  const key = r.key !== undefined && <span className="k"><span aria-hidden="true">"</span>{r.key}<span aria-hidden="true">"</span>:</span>
  if (r.kind === 'leaf') return <div className="row leaf" role="treeitem" style={pad}>{guides}<span className="gut" />{key}<span className="val"><Leaf value={r.value} />{!r.last && <span className="m">,</span>}</span></div>
  const isOpen = open[i]; const arr = r.kind === 'arr'
  return <div className="row" role="treeitem" style={pad}>{guides}{r.count ? <button className="gut" tabIndex={-1} onClick={() => toggle(i)}>{isOpen ? '▾' : '▸'}</button> : <span className="gut" />}{key}<span className="m">{!r.count ? (arr ? '[]' : '{}') : isOpen ? (arr ? '[' : '{') : (arr ? '[…]' : '{…}')}</span></div>
}
function FlatTree({ value, rowsIn, openDepth, api }) {
  const rows = useMemo(() => rowsIn ?? flatten(value), [value, rowsIn])
  const [open, setOpen] = useState(() => { const o = new Uint8Array(rows.length); rows.forEach((r, i) => { if (r.kind !== 'leaf' && r.depth < openDepth) o[i] = 1 }); return o })
  open.rowsKind = rows.map((r) => r.kind)
  const vis = useMemo(() => visibleRows(rows, open), [rows, open])
  const toggle = (i) => setOpen((o) => { const n = o.slice(); n[i] = n[i] ? 0 : 1; return n })
  api.expandAll = (t) => setOpen(() => { const o = new Uint8Array(rows.length); if (t) o.fill(1); return o })
  const ref = useRef(null)
  const v = useVirtualizer({ count: vis.length, getScrollElement: () => ref.current, estimateSize: () => 19, overscan: 20 })
  return <div className="scroll" ref={ref} role="tree"><div style={{ height: v.getTotalSize(), position: 'relative' }}>
    {v.getVirtualItems().map((it) => <div key={it.key} style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${it.start}px)` }}><FlatRow r={rows[vis[it.index]]} i={vis[it.index]} open={open} toggle={toggle} /></div>)}
  </div></div>
}

// ---------- Harness ----------
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
window.bench = async function (mode, text, openDepth, action) {
  document.getElementById('root')?.remove(); const host = document.createElement('div'); host.id = 'root'; document.body.appendChild(host)
  await nextFrame()
  const api = {}; const t0 = performance.now()
  const value = JSON.parse(text); const tParse = performance.now()
  const root = createRoot(host)
  flushSync(() => root.render(mode === 'nested' ? <NestedTree value={value} openDepth={openDepth} api={api} /> : <FlatTree value={value} openDepth={openDepth} api={api} />))
  const tRender = performance.now(); void host.offsetHeight; const tLayout = performance.now()
  await nextFrame(); const tFrame = performance.now()
  const res = { mode, openDepth, parse_ms: +(tParse - t0).toFixed(1), render_ms: +(tRender - tParse).toFixed(1), layout_ms: +(tLayout - tRender).toFixed(1), first_frame_ms: +(tFrame - t0).toFixed(1), dom_elements: host.querySelectorAll('*').length, rows_in_dom: host.querySelectorAll('.row').length }
  if (action === 'expandAll') {
    const a0 = performance.now(); flushSync(() => api.expandAll(true)); void host.offsetHeight; await nextFrame()
    res.expand_all_ms = +(performance.now() - a0).toFixed(1); res.dom_elements_after_expand = host.querySelectorAll('*').length
  }
  // Scroll the response from top to bottom in 40 steps and record the slowest frame.
  const sc = host.querySelector('.scroll'); let worst = 0
  for (let s = 1; s <= 40; s++) { const f0 = performance.now(); sc.scrollTop = (sc.scrollHeight * s) / 40; await nextFrame(); worst = Math.max(worst, performance.now() - f0) }
  res.worst_scroll_step_ms = +worst.toFixed(1)
  if (performance.memory) res.js_heap_mb = +(performance.memory.usedJSHeapSize / 1048576).toFixed(1)
  root.unmount(); return res
}
