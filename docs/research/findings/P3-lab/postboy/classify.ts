// Prototype: classify what a deploy changed, using only Postboy's own stored contract form (the mapped
// plan ADR 031 already keeps per environment), not the raw spec. Rule ids borrow oasdiff's names so the
// two can be compared line by line.
import { readFileSync } from 'node:fs'

type F = { name: string; type: string; required: boolean; nullable: boolean; enum_values: string[] | null; resource_key: string | null; description: string | null }
type Level = 'breaking' | 'warning' | 'additive'
type Change = { level: Level; id: string; endpoint: string; where: string }

const [a, b] = [process.argv[2], process.argv[3]].map((p) => JSON.parse(readFileSync(p, 'utf8')))
const res = (plan: any) => new Map<string, F[]>(plan.resources.map((r: any) => [r.key, r.fields]))
const [ra, rb] = [res(a), res(b)]
const lim = (d: string | null | undefined) => {
  const g = (l: string) => { const m = (d ?? '').match(new RegExp(`(?:^|· )${l} (-?[0-9.]+)`)); return m ? Number(m[1]) : undefined }
  return { min: g('min'), max: g('max') }
}

function fieldDiff(side: 'request' | 'response', ep: string, prefix: string, oldF: F[], newF: F[], out: Change[], seen = new Set<string>()) {
  const on = new Map(oldF.map((f) => [f.name, f])), nn = new Map(newF.map((f) => [f.name, f]))
  const at = (n: string) => `${prefix}${n}`
  const push = (level: Level, id: string, where: string) => out.push({ level, id, endpoint: ep, where })
  for (const [n, o] of on) {
    const x = nn.get(n)
    if (!x) { push(side === 'response' ? (o.required ? 'breaking' : 'warning') : 'warning', `${side}-property-removed`, at(n)); continue }
    if (o.type !== x.type) push('breaking', `${side}-property-type-changed`, `${at(n)}: ${o.type} → ${x.type}`)
    if (side === 'request' && !o.required && x.required) push('breaking', 'request-property-became-required', at(n))
    if (side === 'response' && o.required && !x.required) push('breaking', 'response-property-became-optional', at(n))
    if (side === 'response' && !o.nullable && x.nullable) push('breaking', 'response-property-became-nullable', at(n))
    if (side === 'request' && o.nullable && !x.nullable) push('breaking', 'request-property-became-not-nullable', at(n))
    const ov = new Set(o.enum_values ?? []), xv = new Set(x.enum_values ?? [])
    for (const v of xv) if (!ov.has(v) && ov.size) push(side === 'response' ? 'warning' : 'additive', `${side}-property-enum-value-added`, `${at(n)}: ${v}`)
    for (const v of ov) if (!xv.has(v) && xv.size) push(side === 'request' ? 'breaking' : 'additive', `${side}-property-enum-value-removed`, `${at(n)}: ${v}`)
    if (side === 'request') {
      const [lo, lx] = [lim(o.description), lim(x.description)]
      if (lx.max !== undefined && (lo.max === undefined || lx.max < lo.max)) push('breaking', 'request-property-max-decreased', at(n))
      if (lx.min !== undefined && (lo.min === undefined || lx.min > lo.min)) push('breaking', 'request-property-min-increased', at(n))
    }
    // Follow nested Resources once per path (a shared Resource is diffed where it is used).
    const rk = o.resource_key && o.resource_key === x.resource_key ? o.resource_key : null
    if (rk && !seen.has(rk)) fieldDiff(side, ep, `${at(n)}.`, ra.get(rk) ?? [], rb.get(rk) ?? [], out, new Set([...seen, rk]))
  }
  for (const [n, x] of nn) if (!on.has(n)) push(side === 'request' && x.required ? 'breaking' : 'additive', side === 'request' ? (x.required ? 'new-required-request-property' : 'new-optional-request-property') : 'response-property-added', at(n))
}

const out: Change[] = []
const ea = new Map(a.endpoints.map((e: any) => [e.key, e])), eb = new Map(b.endpoints.map((e: any) => [e.key, e]))
for (const [k, o] of ea as Map<string, any>) {
  const x = (eb as Map<string, any>).get(k)
  if (!x) { out.push({ level: 'breaking', id: 'endpoint-removed', endpoint: k, where: '' }); continue }
  fieldDiff('request', k, '', o.request, x.request, out)
  const qo = new Map(o.query.map((q: any) => [q.key, q])), qx = new Map(x.query.map((q: any) => [q.key, q]))
  for (const [n, q] of qx as Map<string, any>) {
    const p: any = qo.get(n)
    if (!p) { out.push({ level: q.required ? 'breaking' : 'additive', id: q.required ? 'new-required-request-parameter' : 'new-optional-request-parameter', endpoint: k, where: `query ${n}` }); continue }
    const [lo, lx] = [lim(p.description), lim(q.description)]
    if (lx.max !== undefined && (lo.max === undefined || lx.max < lo.max)) out.push({ level: 'breaking', id: 'request-parameter-max-decreased', endpoint: k, where: `query ${n}: ${lo.max} → ${lx.max}` })
    if (!p.required && q.required) out.push({ level: 'breaking', id: 'request-parameter-became-required', endpoint: k, where: `query ${n}` })
  }
  if (o.resource !== x.resource || o.shape !== x.shape || o.wrapped !== x.wrapped) out.push({ level: 'breaking', id: 'response-shape-changed', endpoint: k, where: `${o.resource} ${o.shape} → ${x.resource} ${x.shape}` })
  else if (o.resource) fieldDiff('response', k, 'data.', ra.get(o.resource) ?? [], rb.get(x.resource) ?? [], out, new Set([o.resource]))
}
for (const k of eb.keys()) if (!ea.has(k)) out.push({ level: 'additive', id: 'endpoint-added', endpoint: k as string, where: '' })

const count = (l: Level) => out.filter((c) => c.level === l).length
const touched = (l: Level) => new Set(out.filter((c) => c.level === l).map((c) => c.endpoint)).size
console.log(`This deploy changed the contract: ${count('breaking')} breaking (${touched('breaking')} endpoints), ${count('warning')} to check, ${count('additive')} additive`)
for (const c of out) console.log(`${c.level.padEnd(9)} ${c.id.padEnd(34)} ${c.endpoint}  ${c.where}`)
