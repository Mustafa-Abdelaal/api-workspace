import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { useUIStore } from '@/lib/store'
import { SaveStatusIndicator } from './SaveStatusIndicator'

const TAB_ID = 'tab-save-status-test'

describe('SaveStatusIndicator', () => {
  beforeEach(() => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: undefined as never } }))
  })

  it('renders nothing when no save has been reported yet', () => {
    const { container } = render(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows Saving… while a save is in flight', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'saving' } }))
    render(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(screen.getByLabelText('Saving changes')).toHaveTextContent('Saving…')
  })

  it('shows Unsaved for a pending edit not yet debounced', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'unsaved' } }))
    render(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(screen.getByLabelText('Unsaved changes')).toHaveTextContent('Unsaved')
  })

  it('reads as view only, not Unsaved, for a member who cannot edit the project', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'unsaved' } }))
    render(<SaveStatusIndicator tabId={TAB_ID} canEdit={false} />)
    expect(screen.getByText(/View only — changes aren.t saved/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Unsaved changes')).not.toBeInTheDocument()
  })

  it('shows Saved once the debounced write resolves', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, [TAB_ID]: 'saved' } }))
    render(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(screen.getByLabelText('All changes saved')).toHaveTextContent('Saved')
  })

  it('shows what changed in a hover/focus tooltip on the Unsaved label', async () => {
    useUIStore.setState((s) => ({
      saveStatus: { ...s.saveStatus, [TAB_ID]: 'unsaved' },
      draftChanges: {
        ...s.draftChanges,
        [TAB_ID]: [{ field: 'method', label: 'Method', before: 'GET', after: 'POST' }],
      },
    }))
    render(<SaveStatusIndicator tabId={TAB_ID} canEdit />)

    const label = screen.getByLabelText('Unsaved changes')
    fireEvent.focus(label)

    const heading = await screen.findByText('Changes to save:')
    expect(heading).toBeInTheDocument()
    const listText = heading.parentElement?.textContent ?? ''
    expect(listText).toContain('Method:')
    expect(listText).toContain('GET')
    expect(listText).toContain('POST')
    expect(listText).toContain('→')
  })

  it('is scoped per tab — another tab\'s status does not leak in', () => {
    useUIStore.setState((s) => ({ saveStatus: { ...s.saveStatus, 'other-tab': 'unsaved' } }))
    const { container } = render(<SaveStatusIndicator tabId={TAB_ID} canEdit />)
    expect(container).toBeEmptyDOMElement()
  })
})
