import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useAuthStore } from '@/lib/authStore'
import { mockUser, mockProjects } from '@/test/handlers'
import { StepAssertionsEditor } from './StepAssertionsEditor'
import type { BatchRuleRowDraft, PerThreadRowDraft } from '@/lib/stepDraft'

const API = 'http://localhost:8000/api'
const projectId = mockProjects[0].id

function renderEditor(overrides: {
  perThreadRows?: PerThreadRowDraft[]
  batchRows?: BatchRuleRowDraft[]
  onChangePerThread?: (rows: PerThreadRowDraft[]) => void
  onChangeBatch?: (rows: BatchRuleRowDraft[]) => void
  threadCount?: number
} = {}) {
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  return renderWithProviders(
    <StepAssertionsEditor
      projectId={projectId}
      perThreadRows={overrides.perThreadRows ?? []}
      batchRows={overrides.batchRows ?? []}
      onChangePerThread={overrides.onChangePerThread ?? vi.fn()}
      onChangeBatch={overrides.onChangeBatch ?? vi.fn()}
      threadCount={overrides.threadCount}
    />,
  )
}

describe('StepAssertionsEditor', () => {
  it('renders the "Each thread" and "Whole batch" sections with no rows by default', () => {
    renderEditor()
    expect(screen.getByRole('group', { name: 'Each thread' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Whole batch' })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Add rule' })).toHaveLength(2)
  })

  it('keeps the worked example out of the step and shows it once, in the Whole batch tooltip (WF-05)', async () => {
    renderEditor()
    expect(screen.queryByText(/5 threads redeem one coupon/i)).not.toBeInTheDocument()
    await userEvent.setup().hover(screen.getByRole('button', { name: 'About whole-batch rules' }))
    const examples = await screen.findAllByText(/5 threads redeem one coupon/i)
    expect(examples).toHaveLength(1)
    expect(examples[0]).toHaveTextContent(/“Whole batch: exactly 1 response with status 200” passes when one wins/)
  })

  it('warns that nothing limits how many threads may succeed on a multi-thread step with no Whole batch rule', () => {
    renderEditor({ threadCount: 5 })
    expect(screen.getByText(/nothing checks how many of the 5 threads may succeed/i)).toBeInTheDocument()
  })

  it('has no such warning for a single-thread step, or once a Whole batch rule exists', () => {
    const { unmount } = renderEditor({ threadCount: 1 })
    expect(screen.queryByText(/nothing checks how many/i)).not.toBeInTheDocument()
    unmount()
    renderEditor({ threadCount: 5, batchRows: [{ id: 'b1', status: '200', operator: 'eq', expected: '1' }] })
    expect(screen.queryByText(/nothing checks how many/i)).not.toBeInTheDocument()
  })

  it('keeps the warning while the only Whole batch row is incomplete, since it would not be saved', () => {
    renderEditor({ threadCount: 5, batchRows: [{ id: 'b1', status: '', operator: 'eq', expected: '' }] })
    expect(screen.getByText(/nothing checks how many of the 5 threads may succeed/i)).toBeInTheDocument()
  })

  it('adding a per-thread rule defaults to a Status code rule', async () => {
    const user = userEvent.setup()
    const onChangePerThread = vi.fn()
    renderEditor({ onChangePerThread })
    await user.click(screen.getAllByRole('button', { name: 'Add rule' })[0])
    expect(onChangePerThread).toHaveBeenCalledWith([
      expect.objectContaining({ type: 'status', operator: 'eq' }),
    ])
  })

  it('shows the status operator/expected fields for a status rule', () => {
    renderEditor({
      perThreadRows: [{ id: '1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' }],
    })
    expect(screen.getByLabelText('Status operator')).toBeInTheDocument()
    expect(screen.getByLabelText('Expected status code')).toHaveValue(201)
    expect(screen.queryByLabelText('Field path')).not.toBeInTheDocument()
  })

  it('shows path/operator/value fields for a field rule, hiding the value input for "exists"', () => {
    renderEditor({
      perThreadRows: [{ id: '1', type: 'field', operator: 'exists', path: 'data.id', expected: '', resourceId: '' }],
    })
    expect(screen.getByLabelText('Field path')).toHaveValue('data.id')
    expect(screen.getByLabelText('Field operator')).toBeInTheDocument()
    expect(screen.queryByLabelText('Expected field value')).not.toBeInTheDocument()
  })

  it('shows a resource picker for a schema rule', async () => {
    server.use(
      http.get(`${API}/projects/${projectId}/resources`, () =>
        HttpResponse.json({ data: [{ id: 'res-1', project_id: projectId, parent_id: null, name: 'UserResource', description: null, created_at: '', updated_at: '' }] }),
      ),
    )
    renderEditor({
      perThreadRows: [{ id: '1', type: 'schema', operator: '', path: '', expected: '', resourceId: '' }],
    })
    expect(await screen.findByLabelText('Resource')).toBeInTheDocument()
  })

  it('removing a per-thread rule fires onChangePerThread without it', async () => {
    const user = userEvent.setup()
    const onChangePerThread = vi.fn()
    const rows: PerThreadRowDraft[] = [
      { id: '1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' },
      { id: '2', type: 'status', operator: 'eq', path: '', expected: '409', resourceId: '' },
    ]
    renderEditor({ perThreadRows: rows, onChangePerThread })
    await user.click(screen.getAllByRole('button', { name: 'Remove assertion rule' })[0])
    expect(onChangePerThread).toHaveBeenCalledWith([rows[1]])
  })

  it('adding a batch rule appends a blank status-distribution row', async () => {
    const user = userEvent.setup()
    const onChangeBatch = vi.fn()
    renderEditor({ onChangeBatch })
    await user.click(screen.getAllByRole('button', { name: 'Add rule' })[1])
    expect(onChangeBatch).toHaveBeenCalledWith([
      expect.objectContaining({ operator: 'eq' }),
    ])
  })

  it('editing a batch rule field updates only that row', () => {
    const onChangeBatch = vi.fn()
    renderEditor({
      batchRows: [{ id: '1', status: '', operator: 'eq', expected: '1' }],
      onChangeBatch,
    })
    fireEvent.change(screen.getByLabelText('Batch rule status code'), { target: { value: '201' } })
    expect(onChangeBatch).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: '1', status: '201' }),
    ])
  })

  it('removing a batch rule fires onChangeBatch without it', async () => {
    const user = userEvent.setup()
    const onChangeBatch = vi.fn()
    const rows: BatchRuleRowDraft[] = [{ id: '1', status: '201', operator: 'eq', expected: '1' }]
    renderEditor({ batchRows: rows, onChangeBatch })
    await user.click(screen.getByRole('button', { name: 'Remove batch rule' }))
    expect(onChangeBatch).toHaveBeenCalledWith([])
  })

  it('marks an empty expected value so Save is not a silent drop', () => {
    renderEditor({
      perThreadRows: [{ id: '1', type: 'status', operator: 'eq', path: '', expected: '', resourceId: '' }],
      batchRows: [{ id: 'b', status: '201', operator: 'eq', expected: '' }],
    })
    const status = screen.getByLabelText('Expected status code')
    expect(status).toHaveAttribute('aria-invalid', 'true')
    expect(status).toHaveAttribute('title', 'Needs a value')
    expect(status).toHaveAttribute('placeholder', 'e.g. 201')
    expect(screen.getByLabelText('Batch rule expected count')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Batch rule status code')).not.toHaveAttribute('aria-invalid')
  })

  it('does not mark a filled row, or a field row with a path and no expected value', () => {
    renderEditor({
      perThreadRows: [
        { id: '1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' },
        { id: '2', type: 'field', operator: 'eq', path: 'data.id', expected: '', resourceId: '' },
      ],
    })
    expect(screen.getByLabelText('Expected status code')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText('Field path')).not.toHaveAttribute('aria-invalid')
    expect(screen.getByLabelText('Expected field value')).not.toHaveAttribute('aria-invalid')
  })

  describe('focus after a removal', () => {
    function Harness({ initialPerThread, initialBatch }: {
      initialPerThread: PerThreadRowDraft[]
      initialBatch: BatchRuleRowDraft[]
    }) {
      const [perThreadRows, setPerThreadRows] = useState(initialPerThread)
      const [batchRows, setBatchRows] = useState(initialBatch)
      return (
        <StepAssertionsEditor
          projectId={projectId}
          perThreadRows={perThreadRows}
          batchRows={batchRows}
          onChangePerThread={setPerThreadRows}
          onChangeBatch={setBatchRows}
        />
      )
    }

    it('removing the first of two per-thread rows moves focus into the remaining per-thread row', () => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
      renderWithProviders(
        <Harness
          initialPerThread={[
            { id: '1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' },
            { id: '2', type: 'status', operator: 'eq', path: '', expected: '409', resourceId: '' },
          ]}
          initialBatch={[]}
        />,
      )
      fireEvent.click(screen.getAllByRole('button', { name: 'Remove assertion rule' })[0])
      const eachGroup = screen.getByRole('group', { name: 'Each thread' })
      const remaining = eachGroup.querySelector<HTMLElement>('[data-row-id]')
      expect(remaining).not.toBeNull()
      expect(document.activeElement).toBe(within(remaining as HTMLElement).getByLabelText('Assertion type'))
    })

    it('removing the only per-thread rule focuses the first Add rule button', () => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
      renderWithProviders(
        <Harness
          initialPerThread={[{ id: '1', type: 'status', operator: 'eq', path: '', expected: '201', resourceId: '' }]}
          initialBatch={[]}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Remove assertion rule' }))
      expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Add rule' })[0])
    })

    it('removing the first of two batch rows focuses the Batch rule status code input of the remaining row', () => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
      renderWithProviders(
        <Harness
          initialPerThread={[]}
          initialBatch={[
            { id: '1', status: '201', operator: 'eq', expected: '1' },
            { id: '2', status: '409', operator: 'eq', expected: '1' },
          ]}
        />,
      )
      fireEvent.click(screen.getAllByRole('button', { name: 'Remove batch rule' })[0])
      const batchGroup = screen.getByRole('group', { name: 'Whole batch' })
      const remaining = within(batchGroup).getByLabelText('Batch rule status code')
      expect(document.activeElement).toBe(remaining)
    })

    it('removing the only batch rule focuses the second Add rule button', () => {
      useAuthStore.setState({ token: 'valid-token', user: mockUser })
      renderWithProviders(
        <Harness
          initialPerThread={[]}
          initialBatch={[{ id: '1', status: '201', operator: 'eq', expected: '1' }]}
        />,
      )
      fireEvent.click(screen.getByRole('button', { name: 'Remove batch rule' }))
      expect(document.activeElement).toBe(screen.getAllByRole('button', { name: 'Add rule' })[1])
    })
  })
})
