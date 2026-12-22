import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import type { ParsedCurl } from '@/lib/parseCurl'
import { URLBar } from './URLBar'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const TAB_ID = 'url-bar-paste-test-tab'

function seedDraft(url = '') {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method: 'GET', url, headers: [], body: '' },
    },
  })
}

function renderBar(onPasteCurl?: (parsed: ParsedCurl) => void) {
  return renderWithProviders(
    <URLBar tabId={TAB_ID} onSend={vi.fn()} isLoading={false} onPasteCurl={onPasteCurl} />,
  )
}

function addressInput() {
  return screen.getByRole('combobox', { name: 'Request URL' })
}

describe('URLBar — pasting a cURL command', () => {
  beforeEach(() => {
    resetUIStore()
    vi.mocked(toast.success).mockClear()
  })

  it('fills from a pasted cURL', async () => {
    const user = userEvent.setup()
    const onPasteCurl = vi.fn()
    seedDraft('')
    renderBar(onPasteCurl)

    await user.click(addressInput())
    await user.paste(`curl -X POST https://x.test/a?p=1 -H 'A: b' -d '{"k":1}'`)

    expect(onPasteCurl).toHaveBeenCalledTimes(1)
    expect(onPasteCurl.mock.calls[0][0]).toMatchObject({
      method: 'POST',
      url: 'https://x.test/a?p=1',
      headers: { A: 'b' },
      body: '{"k":1}',
    })
    expect(addressInput()).toHaveValue('')
    expect(toast.success).toHaveBeenCalledWith('Filled from cURL')
  })

  it('a multi-line command with backslash continuations parses', async () => {
    const user = userEvent.setup()
    const onPasteCurl = vi.fn()
    seedDraft('')
    renderBar(onPasteCurl)

    await user.click(addressInput())
    await user.paste([
      'curl -X POST https://x.test/a?p=1 \\',
      "  -H 'A: b' \\",
      `  -d '{"k":1}'`,
    ].join('\n'))

    expect(onPasteCurl).toHaveBeenCalledTimes(1)
    expect(onPasteCurl.mock.calls[0][0]).toMatchObject({
      method: 'POST',
      url: 'https://x.test/a?p=1',
      headers: { A: 'b' },
      body: '{"k":1}',
    })
    expect(addressInput()).toHaveValue('')
    expect(toast.success).toHaveBeenCalledWith('Filled from cURL')
  })

  it('a fully selected address is replaced', async () => {
    const user = userEvent.setup()
    const onPasteCurl = vi.fn()
    seedDraft('https://old.test/x')
    renderBar(onPasteCurl)

    const input = addressInput() as HTMLInputElement
    await user.click(input)
    input.select()
    await user.paste(`curl -X POST 'https://x.test/a?p=1' -H 'A: b'`)

    expect(onPasteCurl).toHaveBeenCalledTimes(1)
    expect(onPasteCurl.mock.calls[0][0]).toMatchObject({ method: 'POST', url: 'https://x.test/a?p=1' })
    expect(input).toHaveValue('https://old.test/x')
  })

  it('an apply that throws leaves the paste as plain text', async () => {
    const user = userEvent.setup()
    const onPasteCurl = vi.fn(() => { throw new Error('btoa failed') })
    seedDraft('')
    renderBar(onPasteCurl)

    await user.click(addressInput())
    const command = `curl -X POST https://x.test/a -H 'A: b'`
    await user.paste(command)

    expect(onPasteCurl).toHaveBeenCalledTimes(1)
    expect(addressInput()).toHaveValue(command)
    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe(command)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('a plain URL, a curl with no URL (curl -s), a paste into part of an address, and a bar without onPasteCurl stay plain text', async () => {
    const user = userEvent.setup()
    const onPasteCurl = vi.fn()

    // A plain URL pasted into an empty address.
    seedDraft('')
    const plain = renderBar(onPasteCurl)
    await user.click(addressInput())
    await user.paste('https://x.test/b')
    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe('https://x.test/b')
    expect(onPasteCurl).not.toHaveBeenCalled()
    plain.unmount()

    // A cURL command with no URL.
    resetUIStore()
    seedDraft('')
    const noUrl = renderBar(onPasteCurl)
    await user.click(addressInput())
    await user.paste('curl -s')
    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe('curl -s')
    expect(onPasteCurl).not.toHaveBeenCalled()
    noUrl.unmount()

    // A valid command pasted into only part of an address (caret at the end, nothing selected).
    resetUIStore()
    seedDraft('https://old.test/x')
    const partial = renderBar(onPasteCurl)
    const input = addressInput() as HTMLInputElement
    await user.click(input)
    input.setSelectionRange(input.value.length, input.value.length)
    const command = `curl -X POST https://x.test/a -H 'A: b'`
    await user.paste(command)
    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe(`https://old.test/x${command}`)
    expect(onPasteCurl).not.toHaveBeenCalled()
    partial.unmount()

    // A bar with no onPasteCurl handler at all.
    resetUIStore()
    seedDraft('')
    const noHandler = renderBar(undefined)
    await user.click(addressInput())
    await user.paste(command)
    expect(useUIStore.getState().requestDrafts[TAB_ID].url).toBe(command)
    expect(onPasteCurl).not.toHaveBeenCalled()
    noHandler.unmount()
  })
})
