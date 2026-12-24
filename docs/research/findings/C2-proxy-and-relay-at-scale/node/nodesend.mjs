// nodesend: the release engine a Node sidecar would run: N fetch() calls started in the same tick
// (Node's built-in fetch, which is undici: one connection per in-flight request, no per-origin cap).
// Usage: node nodesend.mjs <url> <n> <batch>. Lab only: run with NODE_TLS_REJECT_UNAUTHORIZED=0
// against the self-signed target.
const [url, n, b] = [process.argv[2], Number(process.argv[3]), process.argv[4]]
const u = new URL(url)
u.searchParams.set('b', b)
// Warm the JIT first (a long-running sidecar is warm), against another origin so no connection is reused.
await Promise.all(Array.from({ length: n }, () => fetch(`http://${u.hostname}:9080/warm`).then((r) => r.text())))
const t0 = performance.now()
const sent = []
await Promise.all(Array.from({ length: n }, async () => {
  sent.push(performance.now())
  const r = await fetch(u, { method: 'POST', body: '{"code":"SAVE10"}', headers: { 'content-type': 'application/json' } })
  await r.text()
}))
const rss = process.memoryUsage().rss
console.log(JSON.stringify({ mode: 'node-fresh', n, wall_ms: performance.now() - t0, release_spread_ms: Math.max(...sent) - Math.min(...sent), rss_kb: Math.round(rss / 1024) }))
