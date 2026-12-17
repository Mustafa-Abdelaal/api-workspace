// A small pharmacy-like API with planted contract bugs, to compare contract tools on one target.
// Bugs (each is something a real Laravel API does by accident):
//  B1 POST /invoices with no customer_id      -> 500 (a missing FormRequest rule)
//  B2 POST /invoices with customer_id "abc"   -> 500 (cast before validation)
//  B3 POST /invoices with amount < 0          -> 201 (missing min rule: accepts invalid input)
//  B4 GET  /invoices/{id}                     -> returns an undocumented field `internal_note`
//  B5 GET  /invoices/{id}?id=13               -> `paid_at` null though the contract says non-null
//  B6 GET  /customers?per_page=0              -> 500 (division by zero)
//  B7 GET  /invoices/{id} status is an integer-backed enum (2), correct per contract
//  B8 GET  /payments/{id} returns the second oneOf branch (wallet), correct per contract
import http from 'node:http'

const port = Number(process.argv[2] ?? 8080)
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }

function readBody(req) {
  return new Promise((resolve) => {
    let data = ''
    req.on('data', (c) => { data += c })
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : undefined) } catch { resolve(Symbol.for('bad-json')) } })
  })
}

const invoice = (id) => ({
  id, customer_id: 7, amount: 120.5, currency: 'EGP', status: 2,
  paid_at: id === 13 ? null : '2026-12-01T10:00:00Z',
  items: [{ sku: 'PARA-500', quantity: 2 }],
  internal_note: 'do not show',
})

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x')
  const p = url.pathname
  try {
    let m
    if (req.method === 'GET' && (m = p.match(/^\/api\/v1\/invoices\/([^/]+)$/))) {
      const id = Number(m[1])
      if (!Number.isInteger(id)) return json(res, 404, { message: 'Not found' })
      return json(res, 200, { data: invoice(id) })
    }
    if (req.method === 'POST' && p === '/api/v1/invoices') {
      const b = await readBody(req)
      if (b === Symbol.for('bad-json') || typeof b !== 'object' || b === null || Array.isArray(b)) return json(res, 422, { message: 'The given data was invalid.', errors: { body: ['must be an object'] } })
      if (!('customer_id' in b)) throw new Error('Undefined array key "customer_id"') // B1
      if (typeof b.customer_id !== 'number') { if (Number.isNaN(Number(b.customer_id))) throw new Error('Cannot cast') } // B2
      if (typeof b.amount !== 'number') return json(res, 422, { message: 'The amount field must be a number.', errors: { amount: ['must be a number'] } })
      if (!['EGP', 'USD'].includes(b.currency)) return json(res, 422, { message: 'The selected currency is invalid.', errors: { currency: ['invalid'] } })
      if (b.items !== undefined && !Array.isArray(b.items)) return json(res, 422, { message: 'The items field must be an array.', errors: { items: ['must be an array'] } })
      // B3: no check that amount >= 0
      return json(res, 201, { data: { ...invoice(99), customer_id: Number(b.customer_id), amount: b.amount, currency: b.currency } })
    }
    if (req.method === 'GET' && p === '/api/v1/customers') {
      const per = url.searchParams.has('per_page') ? Number(url.searchParams.get('per_page')) : 15
      if (Number.isNaN(per)) return json(res, 422, { message: 'The per page field must be an integer.', errors: { per_page: ['integer'] } })
      if (per > 100) return json(res, 422, { message: 'The per page field must not be greater than 100.', errors: { per_page: ['max'] } })
      const pages = Math.ceil(40 / per) // B6: per_page=0 -> Infinity, then throws below
      if (!Number.isFinite(pages)) throw new Error('Division by zero')
      return json(res, 200, { data: [{ id: 7, name: 'Nile Pharmacy' }], meta: { current_page: 1, last_page: pages, total: 40 } })
    }
    if (req.method === 'GET' && (m = p.match(/^\/api\/v1\/payments\/([^/]+)$/))) {
      return json(res, 200, { data: { id: Number(m[1]) || 1, method: { kind: 'wallet', provider: 'vodafone-cash', phone: '+201000000000' } } })
    }
    return json(res, 404, { message: 'Not found' })
  } catch (e) {
    return json(res, 500, { message: 'Server Error' })
  }
}).listen(port, '127.0.0.1', () => console.log(`lab api on ${port}`))
