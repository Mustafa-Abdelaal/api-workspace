import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { useUIStore } from '@/lib/store'
import { SaveStatusIndicator } from './SaveStatusIndicator'

const TAB_ID = 'tab-save-status-test'

describe('SaveStatusIndicator', () => {
  beforeEach(() => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: undefined as never } }))
  })

  it('renders nothing when no save has been reported yet', () => {
    const { container } = render(<SaveStatusIndicator tabId={TAB_ID} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows Saving… while a save is in flight', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'saving' } }))
    render(<SaveStatusIndicator tabId={TAB_ID} />)
    expect(screen.getByLabelText('Saving changes')).toHaveTextContent('Saving…')
  })

  it('shows Unsaved for a pending edit not yet debounced', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'unsaved' } }))
    render(<SaveStatusIndicator tabId={TAB_ID} />)
    expect(screen.getByLabelText('Unsaved changes')).toHaveTextContent('Unsaved')
  })

  it('shows Saved once the debounced write resolves', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'saved' } }))
    render(<SaveStatusIndicator tabId={TAB_ID} />)
    expect(screen.getByLabelText('All changes saved')).toHaveTextContent('Saved')
  })

  it('is scoped per tab — another tab\'s status does not leak in', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, 'other-tab': 'unsaved' } }))
    const { container } = render(<SaveStatusIndicator tabId={TAB_ID} />)
    expect(container).toBeEmptyDOMElement()
  })
})
