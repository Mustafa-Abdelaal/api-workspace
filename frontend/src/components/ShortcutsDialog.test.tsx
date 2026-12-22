import { describe, it, expect, vi } from 'vitest'
import { screen, fireEvent, within } from '@testing-library/react'
import { renderWithProviders } from '@/test/renderWithProviders'
import { ShortcutsDialog } from './ShortcutsDialog'

describe('ShortcutsDialog', () => {
  it('renders nothing when closed', () => {
    renderWithProviders(<ShortcutsDialog open={false} onOpenChange={vi.fn()} />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('renders the dialog when open', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(screen.getByText('Keyboard Shortcuts')).toBeInTheDocument()
  })

  it('shows all three wired shortcuts', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByText('Send request')).toBeInTheDocument()
    expect(screen.getByText('Close active tab')).toBeInTheDocument()
    expect(screen.getByText('Search endpoints')).toBeInTheDocument()
  })

  it('shows both Search everywhere shortcuts: Shift twice and Ctrl/Cmd+Shift+K (SEARCH-01)', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getAllByText('Search everywhere')).toHaveLength(1)
    expect(screen.getByText('Shift Shift')).toBeInTheDocument()
    expect(screen.getByText('Ctrl+Shift+K')).toBeInTheDocument()
  })

  it('advertises the Save shortcut (2026-08-30 auto-save removal — Ctrl+S is real, was previously undocumented; it saves a workflow too)', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByText('Save')).toBeInTheDocument()
  })

  it('shows the Track H tab-switching and new-project shortcuts', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByText('Switch to tab 1–9')).toBeInTheDocument()
    expect(screen.getByText('New project')).toBeInTheDocument()
  })

  it('lists new endpoint and next/previous tab, and Postman\'s own keys for tab numbers and reopening a tab', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByText('New endpoint')).toBeInTheDocument()
    expect(screen.getByText('Alt+Shift+E')).toBeInTheDocument()
    expect(screen.getByText('Previous / next tab')).toBeInTheDocument()
    expect(screen.getByText('Switch view: Run · Contract · Examples · History')).toBeInTheDocument()
    expect(screen.getByText('Alt+Shift+1–4')).toBeInTheDocument()
    expect(screen.getByText('Ctrl/⌘+1–8')).toBeInTheDocument()
    expect(screen.getByText('Ctrl/⌘+Shift+T')).toBeInTheDocument()
  })

  it('shows the Phase 5.11 shortcuts (focus URL bar, format body, cycle environment)', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByText('Focus URL bar')).toBeInTheDocument()
    expect(screen.getByText('Format request body')).toBeInTheDocument()
    expect(screen.getByText('Cycle active environment')).toBeInTheDocument()
  })

  it('lists one browser-safe chord for each action browsers reserve, with no desktop-only extras', () => {
    renderWithProviders(<ShortcutsDialog open onOpenChange={() => {}} />)
    expect(screen.getByText('Alt+W')).toBeInTheDocument()
    expect(screen.getByText('Alt+Shift+D')).toBeInTheDocument()
    expect(screen.getByText('Alt+Shift+N')).toBeInTheDocument()
    expect(screen.getByText('Alt+Shift+W')).toBeInTheDocument()
    expect(screen.queryByText(/desktop app also accepts/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Ctrl\+W|Ctrl\+Shift\+T|Ctrl\+Shift\+N/)).not.toBeInTheDocument()
  })

  it('shows the Workflow shortcuts (Finding 14)', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByText('Open Workflow panel')).toBeInTheDocument()
    expect(screen.getByText('Run active workflow')).toBeInTheDocument()
  })

  it('shows Mac and Win/Linux columns', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    expect(screen.getByText('Mac')).toBeInTheDocument()
    expect(screen.getByText('Win / Linux')).toBeInTheDocument()
  })

  it('lists the Postman key beside ours, and a dash where Postman has none', () => {
    renderWithProviders(<ShortcutsDialog open onOpenChange={vi.fn()} />)
    expect(screen.getByText('In Postman')).toBeInTheDocument()
    const closeRow = screen.getByText('Close active tab').closest('tr') as HTMLElement
    expect(within(closeRow).getByText('Alt+W')).toBeInTheDocument()
    expect(within(closeRow).getByText('Ctrl/⌘+W')).toBeInTheDocument()
    const newRequestRow = screen.getByText('New request').closest('tr') as HTMLElement
    expect(within(newRequestRow).getByText('Ctrl/⌘+T')).toBeInTheDocument()
    expect(within(newRequestRow).getByText('Alt+N')).toBeInTheDocument()
    expect(within(newRequestRow).getByText('⌥N')).toBeInTheDocument()
    const workflowRow = screen.getByText('Open Workflow panel').closest('tr') as HTMLElement
    expect(within(workflowRow).getByText('—')).toBeInTheDocument()
  })

  it('lists Ctrl/⌘+O for Import Postman / OpenAPI, Postman\'s own key', () => {
    renderWithProviders(<ShortcutsDialog open onOpenChange={vi.fn()} />)
    const importRow = screen.getByText('Import Postman / OpenAPI').closest('tr') as HTMLElement
    expect(within(importRow).getByText('⌘O')).toBeInTheDocument()
    expect(within(importRow).getByText('Ctrl+O')).toBeInTheDocument()
    expect(within(importRow).getByText('Ctrl/⌘+O')).toBeInTheDocument()
  })

  it('shows the next-area shortcut with Alt+Shift+J / ⌥⇧J', () => {
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={vi.fn()} />)
    const row = screen.getByText('Next area (sidebar · request · response)').closest('tr') as HTMLElement
    expect(within(row).getByText('Alt+Shift+J')).toBeInTheDocument()
    expect(within(row).getByText('⌥⇧J')).toBeInTheDocument()
  })

  it('calls onOpenChange(false) when the dialog close button is clicked', () => {
    const onOpenChange = vi.fn()
    renderWithProviders(<ShortcutsDialog open={true} onOpenChange={onOpenChange} />)
    const closeBtn = screen.getByRole('button', { name: /close/i })
    fireEvent.click(closeBtn)
    expect(onOpenChange).toHaveBeenCalled()
    expect(onOpenChange.mock.calls[0][0]).toBe(false)
  })
})
