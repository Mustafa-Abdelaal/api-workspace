// Prototype of a fixed, non-scripted "Try bad inputs" list, built only from what Postboy already stores
// for an endpoint (request fields from the real mapper, constraints parsed from the description text the
// mapper writes, e.g. "min 0 · max 255"). One valid base body, then one change per case. No randomness.
import { readFileSync } from 'node:fs'

type F = { name: string; type: string; required: boolean; nullable: boolean; enum_values: string[] | null; description: string | null }
const plan = JSON.parse(readFileSync(process.argv[2] ?? 'mapped-v1.json', 'utf8'))
const base = process.argv[3] ?? 'http://127.0.0.1:8080'

function limits(f: F) {
  const d = f.description ?? ''
  const num = (label: string) => { const m = d.match(new RegExp(`(?:^|· )${label} (-?[0-9.]+)`)); return m ? Number(m[1]) : undefined }
  return { min: num('min'), max: num('max') }
}
function valid(f: F): unknown {
  const { min } = limits(f)
  switch (f.type) {
    case 'integer': return Math.max(1, min ?? 1)
    case 'number': return Math.max(1, min ?? 1)
    case 'boolean': return true
    case 'array': return []
    case 'object': return {}
    case 'enum': return f.enum_values?.[0] ?? 'x'
    default: return 'text'
  }
}
const WRONG: Record<string, unknown> = { string: 12345, integer: 'abc', number: 'abc', boolean: 'yes', array: 'abc', object: 'abc', enum: 12345 }

type Case = { kind: string; field: string; body: unknown }
function casesFor(fields: F[]): Case[] {
  const good = Object.fromEntries(fields.filter((f) => f.required).map((f) => [f.name, valid(f)]))
  const out: Case[] = [{ kind: 'empty_body', field: '(body)', body: {} }, { kind: 'not_an_object', field: '(body)', body: [] }]
  for (const f of fields) {
    const withV = (v: unknown) => ({ ...good, [f.name]: v })
    if (f.required) { const { [f.name]: _, ...rest } = good; out.push({ kind: 'missing_required', field: f.name, body: rest }) }
    out.push({ kind: 'wrong_type', field: f.name, body: withV(WRONG[f.type] ?? 12345) })
    if (!f.nullable) out.push({ kind: 'null_not_allowed', field: f.name, body: withV(null) })
    if (f.type === 'enum') out.push({ kind: 'enum_outside', field: f.name, body: withV('__not_allowed__') })
    const { min, max } = limits(f)
    if ((f.type === 'integer' || f.type === 'number') && min !== undefined) out.push({ kind: 'below_min', field: f.name, body: withV(min - 1) })
    if ((f.type === 'integer' || f.type === 'number') && max !== undefined) out.push({ kind: 'above_max', field: f.name, body: withV(max + 1) })
    if (f.type === 'string' && max !== undefined) out.push({ kind: 'too_long', field: f.name, body: withV('x'.repeat(max + 1)) })
  }
  return out
}

const ep = plan.endpoints.find((e: any) => e.key === 'POST /api/v1/invoices')
const cases = casesFor(ep.request)
const tally: Record<string, number> = {}
for (const c of cases) {
  const res = await fetch(base + '/api/v1/invoices', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(c.body) })
  const outcome = res.status >= 500 ? 'SERVER ERROR' : res.status < 300 ? 'ACCEPTED (should be refused)' : 'refused (ok)'
  tally[outcome] = (tally[outcome] ?? 0) + 1
  console.log(`${c.kind.padEnd(17)} ${c.field.padEnd(12)} -> ${res.status} ${outcome}`)
}
console.log(`${cases.length} cases:`, tally)
