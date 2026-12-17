// Deterministic fixtures for the U2 lab. Run: node make-fixtures.mjs
// orders-50.json: a Laravel-style paginated list of 50 orders (the brief's "most common big response").
// orders-N.json: the same shape with N orders, for size tests. contract.json: the Order contract
// as Postboy stores it (name, type, required, nullable, enum_values, nested resource fields).
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
const here = dirname(fileURLToPath(import.meta.url))
let seed = 42
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const pick = (a) => a[Math.floor(rnd() * a.length)]
const CROCK = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const ulid = () => '01J' + Array.from({ length: 23 }, () => pick(CROCK)).join('')
const first = ['Amira', 'Omar', 'Laila', 'Youssef', 'Nour', 'Karim', 'Salma', 'Hassan', 'Mariam', 'Tarek']
const last = ['Saleh', 'Fathy', 'Mansour', 'Ibrahim', 'Gamal', 'Nasser', 'Hafez', 'Zaki']
const cities = ['Cairo', 'Giza', 'Alexandria', 'Mansoura', 'Tanta', 'Aswan']
const products = [['PAR-500', 'Paracetamol 500mg x20', 18.5], ['AMX-250', 'Amoxicillin 250mg x12', 42], ['VTD-1K', 'Vitamin D3 1000 IU x30', 95], ['OMP-20', 'Omeprazole 20mg x14', 61.25], ['IBU-400', 'Ibuprofen 400mg x24', 27], ['SAL-INH', 'Salbutamol inhaler', 88]]
const statuses = ['pending', 'paid', 'shipped', 'delivered', 'cancelled']
function order(i) {
  const fn = pick(first), ln = pick(last)
  const items = Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => {
    const [sku, name, price] = pick(products); const qty = 1 + Math.floor(rnd() * 3)
    return { id: ulid(), sku, name, quantity: qty, unit_price: price, tax: { rate: 0.14, amount: +(price * qty * 0.14).toFixed(2) } }
  })
  const total = +items.reduce((s, it) => s + it.unit_price * it.quantity + it.tax.amount, 0).toFixed(2)
  return {
    id: ulid(), number: `SO-2026-${String(10000 + i)}`, status: pick(statuses), total, currency: 'EGP',
    placed_at: `2026-12-${String(1 + (i % 16)).padStart(2, '0')}T${String(8 + (i % 12)).padStart(2, '0')}:${String((i * 7) % 60).padStart(2, '0')}:00Z`,
    customer: { id: ulid(), name: `${fn} ${ln}`, email: `${fn}.${ln}${i}@example.com`.toLowerCase(), phone: `+20 10 ${String(1000 + i * 37).slice(-4)} ${String(2000 + i * 53).slice(-4)}` },
    shipping_address: { line1: `${10 + (i % 90)} ${pick(['Tahrir', 'Nile', 'Corniche', 'Pyramids', 'Salah Salem'])} St`, city: pick(cities), country: 'EG', geo: { lat: +(30 + rnd()).toFixed(5), lng: +(31 + rnd()).toFixed(5) } },
    items, notes: rnd() < 0.7 ? null : 'Leave at the pharmacy counter', tags: rnd() < 0.5 ? [] : [pick(['priority', 'gift', 'refill', 'cold-chain'])],
  }
}
function page(n, perPage = n) {
  seed = 42
  const data = Array.from({ length: n }, (_, i) => order(i))
  return { data, links: { first: 'https://api.example.com/orders?page=1', last: 'https://api.example.com/orders?page=4', prev: null, next: 'https://api.example.com/orders?page=2' },
    meta: { current_page: 1, from: 1, last_page: 4, path: 'https://api.example.com/orders', per_page: perPage, to: n, total: n * 4 } }
}
const out = (name, v, pretty = true) => { const s = JSON.stringify(v, null, pretty ? 2 : 0); writeFileSync(join(here, name), s); return s.length }
// The drifted copy: five realistic mismatches, one of each kind the drift validator reports, plus one extra field.
const drift = page(50)
drift.data[3].total = '129.50'                 // type_mismatch (number expected, string given)
delete drift.data[7].currency                  // missing_required
drift.data[12].status = 'on_hold'              // enum_breach
drift.data[20].customer.phone = null           // nullable_violation (phone not nullable)
drift.data[31].legacy_ref = 'OLD-55120'        // extra field (not in contract; the validator does not report it today)
drift.data[31].items[0].discount = 5           // extra field, nested
console.log('orders-50.json', out('orders-50.json', page(50)), 'bytes')
console.log('orders-50-drift.json', out('orders-50-drift.json', drift), 'bytes')
for (const n of [500, 2000, 20000]) console.log(`orders-${n}.json`, out(`orders-${n}.json`, page(n)), 'bytes')
// A response with integers past 2^53 (ids from a Snowflake-style service) and a decimal with many digits.
writeFileSync(join(here, 'bigint.json'), '{\n  "id": 1234567890123456789,\n  "parent_id": 9007199254740993,\n  "safe": 9007199254740991,\n  "price": 0.1000000000000000055511151231257827,\n  "ok": 42\n}\n')
const F = (name, type, o = {}) => ({ name, type, required: true, nullable: false, ...o })
const contract = {
  Order: [F('id', 'string'), F('number', 'string'), F('status', 'enum', { enum_values: statuses }), F('total', 'number'), F('currency', 'string'),
    F('placed_at', 'string'), F('customer', 'object', { resource: 'Customer' }), F('shipping_address', 'object', { resource: 'Address' }),
    F('items', 'array', { resource: 'OrderItem' }), F('notes', 'string', { required: false, nullable: true }), F('tags', 'array')],
  Customer: [F('id', 'string'), F('name', 'string'), F('email', 'string'), F('phone', 'string')],
  Address: [F('line1', 'string'), F('city', 'string'), F('country', 'string'), F('geo', 'object', { required: false })],
  OrderItem: [F('id', 'string'), F('sku', 'string'), F('name', 'string'), F('quantity', 'integer'), F('unit_price', 'number'), F('tax', 'object')],
}
out('contract.json', contract)
