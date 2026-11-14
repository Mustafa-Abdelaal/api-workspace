import { afterEach, describe, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import { revealStep } from './revealStep'

describe('revealStep', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('scrolls the step\'s endpoint search into view and focuses it', async () => {
    const input = document.createElement('input')
    input.setAttribute('data-testid', 'endpoint-picker-input-k1')
    const scrollIntoView = vi.fn()
    input.scrollIntoView = scrollIntoView
    document.body.appendChild(input)

    revealStep('k1')

    await waitFor(() => expect(document.activeElement).toBe(input))
    expect(scrollIntoView).toHaveBeenCalledTimes(1)
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest' })
  })

  it('does nothing for a step that is not on the page', async () => {
    revealStep('missing')

    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    expect(document.activeElement).toBe(document.body)
  })

  it('keeps trying while the picker is still disabled, then focuses it', async () => {
    const input = document.createElement('input')
    input.setAttribute('data-testid', 'endpoint-picker-input-k2')
    input.disabled = true
    document.body.appendChild(input)

    revealStep('k2')
    await new Promise((resolve) => requestAnimationFrame(resolve))
    expect(document.activeElement).not.toBe(input)

    input.disabled = false
    await waitFor(() => expect(document.activeElement).toBe(input))
  })

  it('leaves the cursor alone once the user has moved it to another field', async () => {
    const input = document.createElement('input')
    input.setAttribute('data-testid', 'endpoint-picker-input-k3')
    input.disabled = true
    document.body.appendChild(input)
    const other = document.createElement('input')
    document.body.appendChild(other)

    revealStep('k3')
    await new Promise((resolve) => requestAnimationFrame(resolve))

    other.focus()
    input.disabled = false
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))

    expect(document.activeElement).toBe(other)
  })
})
