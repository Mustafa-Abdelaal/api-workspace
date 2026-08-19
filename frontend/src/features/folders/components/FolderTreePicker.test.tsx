import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FolderTreePicker } from './FolderTreePicker'
import type { Folder } from '@/types/folder'

const rootFolder: Folder = {
  id: 'root-1',
  project_id: 'proj-1',
  parent_id: null,
  name: 'Users',
  order: 0,
  created_at: '',
  updated_at: '',
}

const subFolder: Folder = {
  id: 'sub-1',
  project_id: 'proj-1',
  parent_id: 'root-1',
  name: 'Admin',
  order: 0,
  created_at: '',
  updated_at: '',
}

const subSubFolder: Folder = {
  id: 'subsub-1',
  project_id: 'proj-1',
  parent_id: 'sub-1',
  name: 'Permissions',
  order: 0,
  created_at: '',
  updated_at: '',
}

const folders = [rootFolder, subFolder]
const deepFolders = [rootFolder, subFolder, subSubFolder]

function renderPicker(props: Partial<Parameters<typeof FolderTreePicker>[0]> = {}) {
  const onChange = vi.fn()
  render(
    <FolderTreePicker
      folders={folders}
      value={null}
      onChange={onChange}
      {...props}
    />,
  )
  return { onChange }
}

describe('FolderTreePicker', () => {
  // ── Label rendering ────────────────────────────────────────────────────────

  it('shows "None (root)" label when value is null', () => {
    renderPicker({ value: null })
    expect(screen.getByRole('button', { name: /select folder/i })).toHaveTextContent('None (root)')
  })

  it('shows root folder name when value matches a root folder', () => {
    renderPicker({ value: rootFolder.id })
    expect(screen.getByRole('button', { name: /select folder/i })).toHaveTextContent('Users')
  })

  it('shows "Parent / Child" label when value matches a subfolder', () => {
    renderPicker({ value: subFolder.id })
    expect(screen.getByRole('button', { name: /select folder/i })).toHaveTextContent('Users / Admin')
  })

  it('shows "None (root)" when value does not match any folder', () => {
    renderPicker({ value: 'unknown-id' })
    expect(screen.getByRole('button', { name: /select folder/i })).toHaveTextContent('None (root)')
  })

  it('shows the full ancestor breadcrumb for a folder nested three levels deep', () => {
    renderPicker({ folders: deepFolders, value: subSubFolder.id })
    expect(screen.getByRole('button', { name: /select folder/i })).toHaveTextContent('Users / Admin / Permissions')
  })

  // ── Popover open ───────────────────────────────────────────────────────────

  it('opens popover on trigger click — folder option becomes visible', async () => {
    const user = userEvent.setup()
    renderPicker()
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    // "Users" only appears when the popover is open
    expect(await screen.findByRole('option', { name: 'Users' })).toBeInTheDocument()
  })

  it('renders a folder icon on each row, matching the sidebar tree treatment', async () => {
    const user = userEvent.setup()
    renderPicker()
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    const option = await screen.findByRole('option', { name: 'Users' })
    expect(option.querySelector('.lucide-folder, .lucide-folder-open')).not.toBeNull()
  })

  it('shows "None (root)" option inside the opened popover', async () => {
    const user = userEvent.setup()
    renderPicker({ value: rootFolder.id })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    const dialog = await screen.findByRole('dialog')
    // "None (root)" inside the popover (separate from the trigger label)
    expect(dialog).toHaveTextContent('None (root)')
  })

  // ── Selection ──────────────────────────────────────────────────────────────

  it('calls onChange with null when "None (root)" is selected', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ value: rootFolder.id })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    const noneOption = await screen.findByText('None (root)')
    await user.click(noneOption)
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(null))
  })

  it('calls onChange with folder id when a root folder is selected', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    await user.click(await screen.findByRole('option', { name: 'Users' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(rootFolder.id))
  })

  // ── Subfolder expand & select ──────────────────────────────────────────────

  it('expands parent folder to show subfolder on expand button click', async () => {
    const user = userEvent.setup()
    renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    // Subfolder is hidden until parent is expanded
    expect(screen.queryByRole('option', { name: 'Admin' })).not.toBeInTheDocument()
    await user.click(await screen.findByTestId('folder-tree-picker-expand-toggle'))
    expect(await screen.findByRole('option', { name: 'Admin' })).toBeInTheDocument()
  })

  it('calls onChange with subfolder id when subfolder is selected', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    await user.click(await screen.findByTestId('folder-tree-picker-expand-toggle'))
    await user.click(await screen.findByRole('option', { name: 'Admin' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(subFolder.id))
  })

  it('auto-expands parent folder when selected value is a subfolder', async () => {
    const user = userEvent.setup()
    renderPicker({ value: subFolder.id })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    // Parent is auto-expanded because its child is selected
    expect(await screen.findByRole('option', { name: 'Admin' })).toBeInTheDocument()
  })

  // ── Unlimited nesting ──────────────────────────────────────────────────────

  it('recurses into a grandchild folder once its parent is expanded (previously hardcoded to never render)', async () => {
    const user = userEvent.setup()
    renderPicker({ folders: deepFolders, value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    await user.click((await screen.findAllByTestId('folder-tree-picker-expand-toggle'))[0])
    expect(screen.queryByRole('option', { name: 'Permissions' })).not.toBeInTheDocument()
    const expandToggles = await screen.findAllByTestId('folder-tree-picker-expand-toggle')
    await user.click(expandToggles[expandToggles.length - 1])
    expect(await screen.findByRole('option', { name: 'Permissions' })).toBeInTheDocument()
  })

  it('auto-expands every ancestor when the selected value is nested three levels deep', async () => {
    const user = userEvent.setup()
    renderPicker({ folders: deepFolders, value: subSubFolder.id })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    expect(await screen.findByRole('option', { name: 'Admin' })).toBeInTheDocument()
    expect(await screen.findByRole('option', { name: 'Permissions' })).toBeInTheDocument()
  })

  it('calls onChange with the grandchild id when a deeply nested folder is selected', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ folders: deepFolders, value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))
    const expandToggles = await screen.findAllByTestId('folder-tree-picker-expand-toggle')
    await user.click(expandToggles[0])
    const nestedExpand = await screen.findAllByTestId('folder-tree-picker-expand-toggle')
    await user.click(nestedExpand[nestedExpand.length - 1])
    await user.click(await screen.findByRole('option', { name: 'Permissions' }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(subSubFolder.id))
  })

  // ── Keyboard-only navigation (P0 a11y fix) ────────────────────────────────
  // The picker previously had no keyboard path at all — every row was a bare
  // `role="option"` div with no tabIndex and no key handler. These repro the fix
  // end-to-end without a single pointer event past the initial trigger click.

  it('is a real listbox — ArrowDown moves aria-activedescendant without any row click', async () => {
    const user = userEvent.setup()
    renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))

    const listbox = screen.getByRole('listbox', { name: /select folder/i })
    expect(listbox).toHaveFocus()

    await user.keyboard('{ArrowDown}')
    const usersOption = screen.getByRole('option', { name: 'Users' })
    expect(listbox).toHaveAttribute('aria-activedescendant', usersOption.id)
  })

  it('selects the highlighted root folder with Enter, no click', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))

    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith(rootFolder.id)
  })

  it('ArrowRight expands a highlighted folder, then ArrowDown+Enter selects its child — no click anywhere', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))

    expect(screen.queryByRole('option', { name: 'Admin' })).not.toBeInTheDocument()
    await user.keyboard('{ArrowDown}{ArrowRight}')
    expect(await screen.findByRole('option', { name: 'Admin' })).toBeInTheDocument()

    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenCalledWith(subFolder.id)
  })

  it('ArrowLeft collapses an expanded folder while it is highlighted', async () => {
    const user = userEvent.setup()
    renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))

    await user.keyboard('{ArrowDown}{ArrowRight}')
    expect(await screen.findByRole('option', { name: 'Admin' })).toBeInTheDocument()

    await user.keyboard('{ArrowLeft}')
    expect(screen.queryByRole('option', { name: 'Admin' })).not.toBeInTheDocument()
  })

  it('ArrowLeft on a collapsed child moves highlight to its parent, not off the list', async () => {
    const user = userEvent.setup()
    const { onChange } = renderPicker({ value: null })
    await user.click(screen.getByRole('button', { name: /select folder/i }))

    // Users -> expand -> Admin (child, no children of its own, collapsed by definition)
    await user.keyboard('{ArrowDown}{ArrowRight}{ArrowDown}')
    expect(await screen.findByRole('option', { name: 'Admin' })).toBeInTheDocument()

    await user.keyboard('{ArrowLeft}{Enter}')
    // Highlight moved back up to the parent ("Users"), not the child, before selecting.
    expect(onChange).toHaveBeenCalledWith(rootFolder.id)
  })

  // ── Disabled state ─────────────────────────────────────────────────────────

  it('trigger is disabled when disabled prop is true', () => {
    renderPicker({ disabled: true })
    expect(screen.getByRole('button', { name: /select folder/i })).toBeDisabled()
  })
})
