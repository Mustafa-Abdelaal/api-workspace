import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ApiError } from '@/lib/api'
import type { Environment } from '@/types/variable'
import { EnvironmentRow } from './EnvironmentRow'

const LOCAL_RESERVED =
  '"local" is reserved for each member\'s private local environment. Pick another name.'

function makeEnv(name: string): Environment {
  return { id: 'env-1', project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

function renderRow(onRename: (name: string) => Promise<unknown>, env = makeEnv('Staging')) {
  return render(
    <EnvironmentRow
      env={env}
      isExpanded={false}
      isActive={false}
      canEdit
      onToggle={() => {}}
      onActivate={() => {}}
      onRename={onRename}
      onDuplicate={() => {}}
      onDelete={() => {}}
    />,
  )
}

async function renameTo(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.dblClick(screen.getByText('Staging'))
  const input = await screen.findByRole('textbox', { name: 'Environment name' })
  await user.clear(input)
  await user.type(input, name)
  await user.keyboard('{Enter}')
  return input
}

describe('EnvironmentRow rename', () => {
  it('a 422 keeps the editor open with the typed text and shows the message', async () => {
    const onRename = vi.fn().mockRejectedValue(
      new ApiError(422, { message: 'The given data was invalid.', errors: { name: [LOCAL_RESERVED] } }),
    )
    const user = userEvent.setup()
    renderRow(onRename)

    const input = await renameTo(user, 'local')

    expect(input).toHaveValue('local')
    expect(input).toHaveAttribute('aria-invalid', 'true')
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(LOCAL_RESERVED)
    expect(screen.queryByText('The given data was invalid.')).not.toBeInTheDocument()
  })

  it('a 422 without a name error falls back to the first other field message, then to the payload message', async () => {
    const user = userEvent.setup()

    const first = renderRow(
      vi.fn().mockRejectedValue(
        new ApiError(422, { message: 'The given data was invalid.', errors: { other: ['X'] } }),
      ),
    )
    await renameTo(user, 'local')
    expect(await screen.findByRole('alert')).toHaveTextContent('X')
    first.unmount()

    renderRow(
      vi.fn().mockRejectedValue(new ApiError(422, { message: 'Payload message' })),
    )
    await renameTo(user, 'local')
    expect(await screen.findByRole('alert')).toHaveTextContent('Payload message')
  })

  it('Enter or blur on the unchanged failed text sends nothing again', async () => {
    const onRename = vi.fn().mockRejectedValue(
      new ApiError(422, { message: 'The given data was invalid.', errors: { name: [LOCAL_RESERVED] } }),
    )
    const user = userEvent.setup()
    renderRow(onRename)

    const input = await renameTo(user, 'local')
    await screen.findByRole('alert')

    await user.keyboard('{Enter}')
    fireEvent.blur(input)

    expect(onRename).toHaveBeenCalledTimes(1)
  })

  it('editing the text clears the message and Enter sends again', async () => {
    const onRename = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(422, { message: 'The given data was invalid.', errors: { name: [LOCAL_RESERVED] } }),
      )
      .mockResolvedValueOnce(undefined)
    const user = userEvent.setup()
    renderRow(onRename)

    const input = await renameTo(user, 'local')
    await screen.findByRole('alert')

    await user.clear(input)
    await user.type(input, 'dev')
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())

    await user.keyboard('{Enter}')

    await waitFor(() => expect(onRename).toHaveBeenCalledTimes(2))
    expect(onRename).toHaveBeenNthCalledWith(2, 'dev')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
  })

  it('Escape closes the editor and drops the message', async () => {
    const onRename = vi.fn().mockRejectedValue(
      new ApiError(422, { message: 'The given data was invalid.', errors: { name: [LOCAL_RESERVED] } }),
    )
    const user = userEvent.setup()
    renderRow(onRename)

    await renameTo(user, 'local')
    await screen.findByRole('alert')

    await user.keyboard('{Escape}')

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Staging')).toBeInTheDocument()
  })

  it('a non-422 failure closes the editor', async () => {
    // The new commit path awaits the rename before it closes, so the field is still open while the
    // request is in flight (the base code closed it synchronously — this assertion fails there).
    let rejectRename: (reason: unknown) => void = () => {}
    const onRename = vi.fn().mockReturnValue(
      new Promise((_resolve, reject) => { rejectRename = reject }),
    )
    const user = userEvent.setup()
    renderRow(onRename)

    await renameTo(user, 'local')

    expect(screen.getByRole('textbox', { name: 'Environment name' })).toBeInTheDocument()

    rejectRename(new ApiError(500, { message: 'Server error' }))

    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('empty, whitespace-only, or unchanged-trimmed text closes without a request', async () => {
    const user = userEvent.setup()

    // Empty.
    const emptyRename = vi.fn()
    const empty = renderRow(emptyRename)
    await user.dblClick(screen.getByText('Staging'))
    const emptyInput = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(emptyInput)
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(emptyRename).not.toHaveBeenCalled()
    empty.unmount()

    // Whitespace only.
    const blankRename = vi.fn()
    const blank = renderRow(blankRename)
    await user.dblClick(screen.getByText('Staging'))
    const blankInput = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(blankInput)
    await user.type(blankInput, '   ')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(blankRename).not.toHaveBeenCalled()
    blank.unmount()

    // Trims to the current name.
    const sameRename = vi.fn()
    renderRow(sameRename)
    await user.dblClick(screen.getByText('Staging'))
    const sameInput = await screen.findByRole('textbox', { name: 'Environment name' })
    await user.clear(sameInput)
    await user.type(sameInput, ' Staging ')
    await user.keyboard('{Enter}')
    await waitFor(() => expect(screen.queryByRole('textbox', { name: 'Environment name' })).not.toBeInTheDocument())
    expect(sameRename).not.toHaveBeenCalled()
  })
})

describe('EnvironmentRow duplicate', () => {
  function renderMenuRow(env: Environment, canEdit: boolean, onDuplicate = vi.fn()) {
    render(
      <EnvironmentRow
        env={env}
        isExpanded={false}
        isActive={false}
        canEdit={canEdit}
        onToggle={() => {}}
        onActivate={() => {}}
        onRename={() => Promise.resolve()}
        onDuplicate={onDuplicate}
        onDelete={() => {}}
      />,
    )
    return onDuplicate
  }

  it('the menu of a shared environment duplicates it', async () => {
    const user = userEvent.setup()
    const onDuplicate = renderMenuRow(makeEnv('Staging'), true)

    await user.click(screen.getByRole('button', { name: 'Actions for Staging' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Duplicate' }))

    expect(onDuplicate).toHaveBeenCalledOnce()
  })

  it('a member who cannot edit has no menu', () => {
    renderMenuRow(makeEnv('Staging'), false)

    expect(screen.queryByRole('button', { name: 'Actions for Staging' })).not.toBeInTheDocument()
  })

  it('a local environment offers no Duplicate', async () => {
    const user = userEvent.setup()
    renderMenuRow({ ...makeEnv('local'), is_local: true }, true)

    await user.click(screen.getByRole('button', { name: 'Actions for local' }))

    expect(await screen.findByRole('menuitem', { name: 'Delete' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Duplicate' })).not.toBeInTheDocument()
  })
})