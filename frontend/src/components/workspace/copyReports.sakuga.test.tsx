import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { playEffect } from '@/lib/sakuga'
import type { ImportPlanChange } from '@/lib/importPostman'
import type { LeftOutRequest } from '@/lib/enrichPostman'
import { ImportChangesReport } from './ImportChangesReport'
import { LeftOutList } from './EnrichSyncedPreview'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const change: ImportPlanChange = { group: 'dropped', what: 'Test script', subject: 'Login', endpointId: 'e1', folderId: null }
const leftOut: LeftOutRequest = { name: 'Login', method: 'POST', path: '/login', reason: 'No match', planId: 'p1' }

describe('import report copy buttons', () => {
  beforeEach(() => {
    vi.mocked(playEffect).mockClear()
  })

  it.each([
    ['the changes report', <ImportChangesReport heading="What changed" collectionName="Shop" changes={[change]} folders={[]} />],
    ['the left-out list', <LeftOutList heading="Left out" items={[leftOut]} showReason />],
  ])('asks for copy-pop on the Copy list button of %s', async (_name, report) => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined)
    render(report)
    const copy = screen.getByRole('button', { name: 'Copy list' })
    await user.click(copy)
    expect(playEffect).toHaveBeenCalledWith(copy, 'copy-pop')
  })
})
