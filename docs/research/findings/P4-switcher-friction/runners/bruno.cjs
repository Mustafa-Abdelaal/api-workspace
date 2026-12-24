// Runs Bruno's own Postman converter (@usebruno/converters) on the P4 fixtures.
// Usage: node bruno.cjs <vendor-node_modules-dir> <fixtures-dir> <out-dir>
const path = require('path')
const fs = require('fs')
const [, , vendorDir, fixtures, out] = process.argv
const c = require(path.join(vendorDir, '@usebruno/converters'))

;(async () => {
  const col = JSON.parse(fs.readFileSync(path.join(fixtures, 'orders.postman_collection.json'), 'utf8'))
  const env = JSON.parse(fs.readFileSync(path.join(fixtures, 'staging.postman_environment.json'), 'utf8'))
  const logs = []
  const origWarn = console.warn
  const origErr = console.error
  console.warn = (...a) => logs.push(['warn', a.map(String).join(' ')])
  console.error = (...a) => logs.push(['error', a.map(String).join(' ')])
  let bru
  try {
    bru = await c.postmanToBruno(col)
  } catch (e) {
    bru = { error: String(e && e.stack || e) }
  }
  let benv
  try {
    benv = await c.postmanToBrunoEnvironment(env)
  } catch (e) {
    benv = { error: String(e && e.stack || e) }
  }
  console.warn = origWarn
  console.error = origErr
  fs.writeFileSync(path.join(out, 'bruno-collection.json'), JSON.stringify(bru, null, 2))
  fs.writeFileSync(path.join(out, 'bruno-environment.json'), JSON.stringify(benv, null, 2))
  fs.writeFileSync(path.join(out, 'bruno-console.json'), JSON.stringify(logs, null, 2))
  console.log('bruno done', Object.keys(bru || {}), logs.length, 'console lines')
})()
