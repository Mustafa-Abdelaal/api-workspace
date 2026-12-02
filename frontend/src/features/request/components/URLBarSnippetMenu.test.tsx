import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { URLBar } from './URLBar'

const TAB_ID = 'snippet-menu-test-tab'

function seedDraft(url = 'https://api.example.com/test') {
  useUIStore.setState({
    requestDrafts: {
      [TAB_ID]: { method: 'GET', url, headers: [], body: '' },
    },
  })
}

function renderBar(onCopySnippet: ((format: 'fetch' | 'python') => void) | undefined) {
  return renderWithProviders(
    <URLBar
      tabId={TAB_ID}
      onSend={vi.fn()}
      isLoading={false}
      onCopyCurl={vi.fn()}
      onEditCurl={vi.fn()}
      onCopySnippet={onCopySnippet}
    />,
  )
}

function openMenu() {
  // userEvent.click on the Base UI dropdown trigger is unreliable in jsdom; fireEvent opens it.
  fireEvent.click(screen.getByRole('button', { name: 'cURL actions menu' }))
}

describe('URLBar — snippet menu rows', () => {
  beforeEach(() => {
    resetUIStore()
  })

  it('shows Copy as fetch and Copy as Python when onCopySnippet is given', async () => {
    seedDraft()
    renderBar(vi.fn())
    openMenu()
    expect(await screen.findByText('Copy as fetch')).toBeInTheDocument()
    expect(await screen.findByText('Copy as Python')).toBeInTheDocument()
  })

  it('clicking a row calls onCopySnippet with its format', async () => {
    const user = userEvent.setup()
    const onCopySnippet = vi.fn()
    const onCopyCurl = vi.fn()
    seedDraft()
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        onCopyCurl={onCopyCurl}
        onEditCurl={vi.fn()}
        onCopySnippet={onCopySnippet}
      />,
    )
    openMenu()
    await user.click(await screen.findByText('Copy as fetch'))
    expect(onCopySnippet).toHaveBeenCalledTimes(1)
    expect(onCopySnippet).toHaveBeenCalledWith('fetch', screen.getByRole('button', { name: 'cURL actions menu' }))
    expect(onCopyCurl).not.toHaveBeenCalled()

    openMenu()
    await user.click(await screen.findByText('Copy as Python'))
    expect(onCopySnippet).toHaveBeenCalledTimes(2)
    expect(onCopySnippet).toHaveBeenLastCalledWith('python', screen.getByRole('button', { name: 'cURL actions menu' }))
    expect(onCopyCurl).not.toHaveBeenCalled()
  })

  it('Copy as cURL calls onCopyCurl with the menu button, which the copy effect plays on', async () => {
    const user = userEvent.setup()
    const onCopyCurl = vi.fn()
    seedDraft()
    renderWithProviders(
      <URLBar
        tabId={TAB_ID}
        onSend={vi.fn()}
        isLoading={false}
        onCopyCurl={onCopyCurl}
        onEditCurl={vi.fn()}
        onCopySnippet={vi.fn()}
      />,
    )
    openMenu()
    await user.click(await screen.findByText('Copy as cURL'))
    expect(onCopyCurl).toHaveBeenCalledTimes(1)
    expect(onCopyCurl).toHaveBeenCalledWith(screen.getByRole('button', { name: 'cURL actions menu' }))
  })

  it('hides the rows without onCopySnippet', async () => {
    seedDraft()
    renderBar(undefined)
    openMenu()
    expect(screen.queryByText('Copy as fetch')).not.toBeInTheDocument()
    expect(screen.queryByText('Copy as Python')).not.toBeInTheDocument()
    expect(screen.getByText('Copy as cURL')).toBeInTheDocument()
  })
})
