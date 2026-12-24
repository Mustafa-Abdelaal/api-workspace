import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { peakInFlight, sendSpreadMs, raceTrust, outcomeGroups } from './raceSummary.mjs'

const t = (i, sentAt, firstByteAt, status = 409, body = '{"error":"used"}') => ({ threadIndex: i, sentAt, firstByteAt, status, body })

test('all overlapping is N', () => assert.equal(peakInFlight([t(0, 0, 10), t(1, 1, 11), t(2, 2, 12)]), 3))
test('back to back is 1 (an answer at the instant of the next send does not overlap)', () =>
  assert.equal(peakInFlight([t(0, 0, 10), t(1, 10, 20), t(2, 20, 30)]), 1))
test('six-wide waves', () => {
  const th = Array.from({ length: 50 }, (_, i) => t(i, Math.floor(i / 6) * 150, Math.floor(i / 6) * 150 + 150))
  assert.equal(peakInFlight(th), 6)
  assert.deepEqual(raceTrust(th), { level: 'partial', peak: 6, of: 50 })
})
test('unknown timing is null, never a guess', () => {
  assert.equal(peakInFlight([t(0, 0, 10), t(1, null, null)]), null)
  assert.equal(raceTrust([t(0, null, null)]).level, 'unknown')
  assert.equal(sendSpreadMs([t(0, 5, 9), t(1, null, 9)]), null)
})
test('serial', () => assert.equal(raceTrust([t(0, 0, 1), t(1, 2, 3)]).level, 'serial'))
test('odd one out first, volatile fields ignored', () => {
  const th = [t(0, 0, 1, 201, '{"id":1,"ok":true}'), ...Array.from({ length: 4 }, (_, i) => t(i + 1, 0, 1, 409, `{"error":"used","request_id":"r${i}"}`))]
  const g = outcomeGroups(th, ['request_id'])
  assert.deepEqual(g.map((x) => [x.status, x.threads.length]), [[201, 1], [409, 4]])
})

// Against the lab's measured runs: the page-side peak equals what the target counted.
test('lab runs: peak from Resource Timing matches the target', () => {
  const file = new URL('../results.jsonl', import.meta.url)
  if (!fs.existsSync(file)) return
  let checked = 0
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.startsWith('{')) continue
    const r = JSON.parse(line)
    if (r.timingGated) continue
    const threads = r.entriesRaw.map((e, i) => ({ threadIndex: i, sentAt: e.rq, firstByteAt: e.rs }))
    assert.equal(peakInFlight(threads), r.serverPeakInHandler, r.case)
    checked++
  }
  assert.ok(checked > 0)
})
