// Feeds live responses from the lab API through Postboy's own drift validator (copied from
// frontend/src/lib at PINNED_COMMIT), using the Field lists Postboy's real mapper produced (mapped-v1.json).
import { readFileSync } from 'node:fs'
import { validateDrift } from './driftValidator.patched.ts'
import { buildResponseRoot, withBuiltinFieldLists } from './responseContract.ts'

const plan = JSON.parse(readFileSync(process.argv[2] ?? 'mapped-v1.json', 'utf8'))
const base = process.argv[3] ?? 'http://127.0.0.1:8080'
const toField = (f: any, owner: string) => ({ id: `${owner}:${f.name}`, fieldable_id: owner, fieldable_type: 'resource', name: f.name, type: f.type,
  required: f.required, nullable: f.nullable, default_value: null, example: null, description: f.description, enum_values: f.enum_values,
  enum_labels: null, sample_value: null, resource_id: f.resource_key, created_at: '', updated_at: '' })
const byId = new Map(plan.resources.map((r: any) => [r.key, r.fields.map((f: any) => toField(f, r.key))]))
const fieldsByResourceId = withBuiltinFieldLists(byId as any)

const cases: Array<[string, string, string, any?]> = [
  ['B4 undocumented field (internal_note)', 'GET', '/api/v1/invoices/5'],
  ['B5 null paid_at', 'GET', '/api/v1/invoices/13'],
  ['B8 second oneOf branch (wallet), correct', 'GET', '/api/v1/payments/1'],
  ['list, correct', 'GET', '/api/v1/customers'],
  ['B3 negative amount accepted', 'POST', '/api/v1/invoices', { customer_id: 1, amount: -1, currency: 'EGP' }],
]
for (const [label, method, path, body] of cases) {
  const res = await fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const json = await res.json()
  const key = `${method} ${path.replace(/\/\d+$/, '/{}')}`
  const ep = plan.endpoints.find((e: any) => e.key === key)
  const root = buildResponseRoot({ resource_id: ep.resource, response_shape: ep.shape, response_wrapped: ep.wrapped } as any, byId.get(ep.resource) as any, [])
  const v = validateDrift(root as any, json, fieldsByResourceId as any)
  console.log(`${label} | ${method} ${path} -> ${res.status} | ${v.length ? v.map((x) => `${x.type} ${x.key}${x.expected ? ` (expected ${x.expected}, got ${x.actual})` : ''}`).join('; ') : 'no drift'}`)
}
