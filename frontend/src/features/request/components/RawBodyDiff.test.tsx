import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { RawBodyDiff } from './RawBodyDiff'

describe('RawBodyDiff', () => {
  it('shows the old value struck through and the new one highlighted, named after the baseline', () => {
    renderWithProviders(<RawBodyDiff before='{\n  "a": 1\n}' after='{\n  "a": 2\n}' />)

    const pre = screen.getByLabelText('Changes from the recording')
    const removed = pre.querySelector('del')
    expect(removed?.textContent).toBe('1')
    expect(removed).toHaveClass('line-through')
    const added = pre.querySelector('ins')
    expect(added?.textContent).toBe('2')
    expect(added).toHaveClass('bg-green-500/10')
  })
})
