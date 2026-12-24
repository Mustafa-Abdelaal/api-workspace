// Generates one synthetic project (folders, endpoints, bodies, one saved example each) and writes it
// in two layouts:  postman/collection.json   — the shape Postboy's exportPostman.ts writes
//                  (JSON.stringify(data, null, 2); bodies and example bodies as JSON *strings*)
//                  files/<folder>/<slug>.yaml  — one file per endpoint, bodies as nested YAML.
// Usage: node gen.mjs <outDir> <scenario>   scenario: base | s1 | s2 | s4 | s5 | a | b
import fs from 'node:fs'
import path from 'node:path'

const [outDir, scenario = 'base'] = process.argv.slice(2)
let seed = 42
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const pick = (a) => a[Math.floor(rnd() * a.length)]
const words = ['order', 'invoice', 'patient', 'claim', 'wallet', 'tenant', 'drug', 'branch', 'stock', 'user', 'coupon', 'refund']
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']

function makeProject() {
  const folders = []
  const endpoints = []
  for (let f = 0; f < 12; f++) {
    const fname = `${words[f]}s`
    folders.push({ id: `F${f}`, name: fname, order: f })
    for (let e = 0; e < 10; e++) {
      const m = pick(methods)
      const body = m === 'GET' || m === 'DELETE' ? null : Object.fromEntries(
        Array.from({ length: 4 + Math.floor(rnd() * 6) }, (_, i) => [`${pick(words)}_${i}`, i % 2 ? Math.floor(rnd() * 1000) : `value ${i}`]))
      const resp = { data: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`${pick(words)}_field_${i}`, i % 3 ? i * 7 : `text ${i}`])) }
      endpoints.push({ id: `E${f}_${e}`, folder: `F${f}`, order: e, method: m, name: `${m} ${fname} ${e}`, path: `/api/${fname}/${e}`, headers: [{ key: 'Accept', value: 'application/json' }], body, example: { name: 'OK', code: 200, body: resp } })
    }
  }
  return { name: 'PMS API', folders, endpoints }
}

const p = makeProject()
const ep = (id) => p.endpoints.find((e) => e.id === id)
switch (scenario) {
  case 's1': { const e = p.endpoints.find((x) => x.body); const k = Object.keys(e.body)[1]; e.body = Object.fromEntries(Object.entries(e.body).map(([kk, v]) => [kk === k ? 'renamed_field' : kk, v])); break } // rename one request-body field
  case 's2': { const e = ep('E0_3'); e.folder = 'F5'; e.order = 99; break } // move one endpoint to another folder
  case 's4': { const e = ep('E2_2'); e.example.body.data.added_field = 'new'; break } // contract grows: example gains a field
  case 's5': { ep('E3_1').order = 2; ep('E3_2').order = 1; break } // swap two endpoints' order
  case 'a': p.endpoints.push({ id: 'E4_new_a', folder: 'F4', order: 50, method: 'GET', name: 'GET added by A', path: '/api/a', headers: [], body: null, example: { name: 'OK', code: 200, body: { ok: true } } }); break
  case 'b': p.endpoints.push({ id: 'E4_new_b', folder: 'F4', order: 51, method: 'GET', name: 'GET added by B', path: '/api/b', headers: [], body: null, example: { name: 'OK', code: 200, body: { ok: true } } }); break
}

// Layout 1: Postman v2.1 as Postboy writes it
const postman = {
  info: { name: p.name, schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  item: p.folders.sort((a, b) => a.order - b.order).map((f) => ({
    name: f.name,
    item: p.endpoints.filter((e) => e.folder === f.id).sort((a, b) => a.order - b.order).map((e) => ({
      name: e.name,
      request: { method: e.method, header: e.headers, url: { raw: `{{baseUrl}}${e.path}`, host: ['{{baseUrl}}'], path: e.path.split('/').filter(Boolean) },
        ...(e.body && { body: { mode: 'raw', raw: JSON.stringify(e.body, null, 2), options: { raw: { language: 'json' } } } }) },
      response: [{ name: e.example.name, code: e.example.code, header: [{ key: 'Content-Type', value: 'application/json' }], body: JSON.stringify(e.example.body, null, 2) }],
    })),
  })),
  variable: [{ key: 'baseUrl', value: 'https://pms.example.test' }],
}
fs.mkdirSync(path.join(outDir, 'postman'), { recursive: true })
fs.writeFileSync(path.join(outDir, 'postman/collection.json'), JSON.stringify(postman, null, 2) + '\n')

// Layout 2: one YAML file per endpoint (minimal emitter: keys sorted as declared, scalars quoted when needed)
const q = (v) => typeof v === 'number' ? String(v) : /^[A-Za-z0-9_ ./{}-]+$/.test(v) && !/^\d/.test(v) ? v : JSON.stringify(v)
function yaml(obj, ind = '') {
  return Object.entries(obj).map(([k, v]) => {
    if (v === null || v === undefined) return null
    if (Array.isArray(v)) return v.length === 0 ? `${ind}${k}: []` : `${ind}${k}:\n` + v.map((x) => `${ind}  - ` + yaml(x, ind + '    ').trimStart()).join('\n')
    if (typeof v === 'object') return `${ind}${k}:\n` + yaml(v, ind + '  ')
    return `${ind}${k}: ${q(v)}`
  }).filter(Boolean).join('\n')
}
const fdir = path.join(outDir, 'files')
fs.rmSync(fdir, { recursive: true, force: true })
for (const f of p.folders) {
  fs.mkdirSync(path.join(fdir, f.name), { recursive: true })
  fs.writeFileSync(path.join(fdir, f.name, '_folder.yaml'), yaml({ name: f.name, order: f.order }) + '\n')
}
for (const e of p.endpoints) {
  const f = p.folders.find((x) => x.id === e.folder)
  const slug = e.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  fs.writeFileSync(path.join(fdir, f.name, `${slug}.${e.id}.yaml`), yaml({ id: e.id, name: e.name, order: e.order, method: e.method, path: e.path, headers: e.headers, body: e.body, examples: [{ name: e.example.name, status: e.example.code, body: e.example.body }] }) + '\n')
}
