import { describe, it, expect, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { PostmanWordsDialog } from './PostmanWordsDialog'

describe('PostmanWordsDialog', () => {
  it('renders nothing when closed', () => {
    renderWithProviders(<PostmanWordsDialog open={false} onOpenChange={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the title and both column headers when open', () => {
    renderWithProviders(<PostmanWordsDialog open onOpenChange={vi.fn()} />)
    expect(screen.getByRole('dialog', { name: 'Coming from Postman' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'In Postman' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'In Postboy' })).toBeInTheDocument()
  })

  it('lists the word pairs, one row per word', () => {
    renderWithProviders(<PostmanWordsDialog open onOpenChange={vi.fn()} />)
    const table = screen.getByRole('table')
    const rows = within(table).getAllByRole('row')
    // One header row plus the twelve words.
    expect(rows).toHaveLength(13)

    const collection = rows.find((row) => within(row).queryByText('Collection')) as HTMLElement
    expect(within(collection).getByText('Project')).toBeInTheDocument()

    const runner = rows.find((row) => within(row).queryByText('Collection Runner')) as HTMLElement
    expect(within(runner).getByText('Workflows')).toBeInTheDocument()

    const preRequest = rows.find((row) => within(row).queryByText('Pre-request scripts')) as HTMLElement
    expect(within(preRequest).getByText('None')).toBeInTheDocument()
  })

  it('keeps the explanation off the screen and reachable on the info icon', () => {
    renderWithProviders(<PostmanWordsDialog open onOpenChange={vi.fn()} />)
    // The trigger is named for assistive tech; the sentence itself is only the sr-only copy.
    const trigger = screen.getByRole('button', { name: 'About Workflows' })
    expect(trigger).toBeInTheDocument()
    expect(screen.getByText(/Threads per step fire the same request many times at once\./)).toHaveClass('sr-only')
  })

  it('calls onOpenChange(false) when the dialog close button is clicked', () => {
    const onOpenChange = vi.fn()
    renderWithProviders(<PostmanWordsDialog open onOpenChange={onOpenChange} />)
    screen.getByRole('button', { name: /close/i }).click()
    expect(onOpenChange).toHaveBeenCalled()
    expect(onOpenChange.mock.calls[0][0]).toBe(false)
  })
})