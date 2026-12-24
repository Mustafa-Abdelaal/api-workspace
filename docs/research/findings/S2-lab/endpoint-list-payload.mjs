// S2 lab: size and parse time of the endpoint list (GET /projects/{id}/endpoints) at 100, 1,000 and 5,000 rows.
// Row shape follows EndpointResource's field names; values are made up but modest (a Postman-imported endpoint).
import zlib from 'node:zlib'
const row = (i) => ({
  id: `01JD8V83JXEFW3YHCZ6H6S${String(i).padStart(4, '0')}`, project_id: '01JD8V83JXEFW3YHCZ6H6SPROJ', folder_id: `01JD8V83JXEFW3YHCZ6H6F${String(i % 40).padStart(4, '0')}`,
  order: i, resource_id: null, response_shape: 'object', response_wrapped: true, request_schema_id: null,
  method: ['GET', 'POST', 'PUT', 'DELETE'][i % 4], path: `/api/v1/customers/{customerId}/orders/${i}`, name: `Get order ${i} for customer`,
  description: 'Returns the order with its lines, totals and shipping status.', notes: null, field_notes: {},
  postman_item_id: `a1b2c3d4-${i}`, auth_type: 'bearer', auth_config: { token: '{{token}}' },
  query_params: [{ key: 'include', value: 'lines', enabled: true }, { key: 'page', value: '1', enabled: false }],
  query_param_docs: [{ key: 'include', description: 'Related data to include', type: 'string', required: false, enum_values: [], enum_labels: [], example: 'lines', default_value: null, sample: null }],
  headers: [{ key: 'Accept', value: 'application/json', enabled: true }, { key: 'X-Tenant', value: '{{tenant}}', enabled: true }],
  path_params: [{ key: 'customerId', value: '{{customerId}}' }],
  body: i % 4 === 1 ? JSON.stringify({ customer_id: 12, lines: [{ sku: 'ABC-1', qty: 2 }, { sku: 'XYZ-9', qty: 1 }], note: 'Leave at the door' }, null, 2) : '',
  body_mode: 'raw', chain_rules: [{ json_path: '$.data.id', variable_key: 'orderId', scope: 'environment' }],
  source: { key: `GET /api/v1/customers/{customerId}/orders/${i}`, removed_at: null }, is_local: false,
  created_at: '2026-11-24T09:30:00.000000Z', updated_at: '2026-12-01T10:00:00.000000Z',
})
const sidebarRow = (r) => ({ id: r.id, folder_id: r.folder_id, order: r.order, method: r.method, path: r.path, name: r.name, source: r.source, is_local: r.is_local })
const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]
for (const n of [100, 1000, 5000]) {
  const rows = Array.from({ length: n }, (_, i) => row(i))
  for (const [shape, data] of [['full rows (today)', rows], ['sidebar fields only', rows.map(sidebarRow)]]) {
    const json = JSON.stringify({ data })
    const parse = []; for (let k = 0; k < 7; k++) { const s = performance.now(); JSON.parse(json); parse.push(performance.now() - s) }
    console.log(JSON.stringify({ test: 'endpoint-list-payload', rows: n, shape, rawKB: Math.round(json.length / 1024),
      gzipKB: Math.round(zlib.gzipSync(json, { level: 6 }).length / 1024), brotliKB: Math.round(zlib.brotliCompressSync(json, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }).length / 1024),
      parseMsNode: +median(parse).toFixed(2) }))
  }
}
