// U3 lab: prints what Chromium's accessibility tree says for each treeitem in ax-tree.html.
// Usage: node ax-dump.mjs ax-tree.html > results/results-ax.json
import { launch } from './launch.mjs';
import path from 'node:path';
const b = await launch();
const p = await b.newPage();
await p.goto('file://' + path.resolve(process.argv[2]));
const cdp = await p.context().newCDPSession(p);
await cdp.send('Accessibility.enable');
const { nodes } = await cdp.send('Accessibility.getFullAXTree');
const prop = (n, k) => n.properties?.find((x) => x.name === k)?.value?.value;
// getFullAXTree is not in document order, so find each treeitem's tree by walking parents.
const byId = new Map(nodes.map((n) => [n.nodeId, n]));
const treeOf = (n) => { for (let c = n; c; c = byId.get(c.parentId)) if (c.role?.value === 'tree') return c.name?.value; return null; };
const out = {};
// document order comes from the DOM: sort by backendDOMNodeId's order in a DOM walk
const { root } = await cdp.send('DOM.getDocument', { depth: -1 });
const order = new Map(); let i = 0; (function walk(d) { order.set(d.backendNodeId, i++); (d.children || []).forEach(walk); })(root);
nodes.sort((a, b) => (order.get(a.backendDOMNodeId) ?? 1e9) - (order.get(b.backendDOMNodeId) ?? 1e9));
for (const n of nodes) {
  const tree = n.role?.value === 'treeitem' ? treeOf(n) : null;
  if (tree) (out[tree] ||= []).push({ name: n.name?.value, level: prop(n, 'level'), posinset: prop(n, 'posinset') ?? null, setsize: prop(n, 'setsize') ?? null, expanded: prop(n, 'expanded') ?? null });
}
console.log(JSON.stringify({ chromium: b.version(), trees: out }, null, 1));
await b.close();
