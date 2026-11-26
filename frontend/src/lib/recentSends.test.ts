import { describe, expect, it } from 'vitest'
import { recentSendScore } from './recentSends'
import type { RecentSend } from '@/lib/store'

function send(overrides: Partial<RecentSend> = {}): RecentSend {
  return {
    id: 'hist-1',
    endpointId: 'ep-1',
    projectId: 'proj-1',
    method: 'POST',
    name: 'Create',
    url: 'https://api.example.com/widgets',
    status: 201,
    sentAt: '2026-11-26T10:00:00.000Z',
    environmentName: 'Staging',
    ...overrides,
  }
}

describe('recentSendScore', () => {
  it('scores a name match above 700', () => {
    const score = recentSendScore(send({ name: 'Create widget' }), 'widget')
    expect(score).not.toBeNull()
    expect(score!).toBeGreaterThanOrEqual(700)
  })

  it('matches a URL substring and penalises the URL length', () => {
    const url = 'https://api.example.com/widgets'
    const score = recentSendScore(send({ url }), 'widgets')
    expect(score).not.toBeNull()
    expect(score!).toBeGreaterThan(590)
    expect(score!).toBeLessThan(600)
    expect(score!).toBeCloseTo(600 - url.length / 100, 5)
  })

  it('matches method and URL words in any order', () => {
    const target = send({ method: 'GET', name: 'List', url: 'https://x.test/orders' })
    const forward = recentSendScore(target, 'get orders')
    const reversed = recentSendScore(target, 'orders get')
    expect(forward).not.toBeNull()
    expect(reversed).not.toBeNull()
    expect(reversed).toBe(forward)
  })

  it('does not match scattered letters in a URL', () => {
    const target = send({ name: 'List', url: 'https://x.test/orders?zone=1' })
    expect(recentSendScore(target, 'xz')).toBeNull()
    expect(recentSendScore(target, 'nothing-here')).toBeNull()
  })
})
