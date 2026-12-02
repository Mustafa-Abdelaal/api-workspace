import { beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderWithProviders } from '@/test/renderWithProviders'
import { useUIStore, resetUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'
import { mockProjects } from '@/test/handlers'
import { ParamsEditor } from './ParamsEditor'
import { HeadersEditor } from './HeadersEditor'
import { FormBodyEditor } from './FormBodyEditor'
import { UrlencodedBodyEditor } from './UrlencodedBodyEditor'
import { MultipartBodyEditor } from './MultipartBodyEditor'

vi.mock('@/lib/sakuga', () => ({ playEffect: vi.fn(() => Promise.resolve()), stopEffects: vi.fn() }))

const TAB_ID = 'kv-editors-sakuga-tab'
const projectId = mockProjects[0].id

function calls(kind: string) {
  return vi.mocked(playEffect).mock.calls.filter((call) => call[1] === kind)
}

describe('key-value editor anime effects', () => {
  beforeEach(() => {
    resetUIStore()
    useUIStore.setState({
      requestDrafts: { [TAB_ID]: { method: 'POST', url: '/test', headers: [], body: '' } },
      formRows: {
        [TAB_ID]: [
          { id: 'row-1', key: 'name', value: 'Alice', enabled: true },
          { id: 'row-2', key: 'email', value: 'a@example.com', enabled: false },
        ],
      },
    })
    vi.mocked(playEffect).mockClear()
  })

  describe('Params', () => {
    function renderParams() {
      return renderWithProviders(<ParamsEditor endpoint={null} projectId={projectId} tabId={TAB_ID} />)
    }

    it('row-add plays on the new row, on the next frame, never the old one', async () => {
      const user = userEvent.setup()
      renderParams()
      await user.click(screen.getByRole('button', { name: 'Add Parameter' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(1))
      const rows = document.querySelectorAll('[data-kv-row]')
      expect(rows).toHaveLength(1)
      expect(calls('row-add')[0][0]).toBe(rows[0])
      await user.click(screen.getByRole('button', { name: 'Add Parameter' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(2))
      expect(calls('row-add')[1][0]).toBe(document.querySelectorAll('[data-kv-row]')[1])
    })

    it('tick plays only when the box becomes checked and untick only when it becomes unchecked', async () => {
      const user = userEvent.setup()
      renderParams()
      await user.click(screen.getByRole('button', { name: 'Add Parameter' }))
      const box = screen.getByRole('checkbox', { name: 'Enable parameter' })
      await user.click(box)
      expect(calls('untick')).toHaveLength(1)
      expect(calls('untick')[0][0]).toBe(box)
      expect(calls('tick')).toHaveLength(0)
      await user.click(box)
      expect(calls('tick')).toHaveLength(1)
      expect(calls('tick')[0][0]).toBe(box)
      expect(calls('untick')).toHaveLength(1)
    })

    it('row-remove plays on the row before it is gone, then the row goes', async () => {
      const user = userEvent.setup()
      renderParams()
      await user.click(screen.getByRole('button', { name: 'Add Parameter' }))
      const row = document.querySelector('[data-kv-row]')
      const during: boolean[] = []
      vi.mocked(playEffect).mockImplementation((target, kind) => {
        if (kind === 'row-remove') during.push((target as Element).isConnected)
        return Promise.resolve()
      })
      await user.click(screen.getByRole('button', { name: 'Remove parameter' }))
      expect(calls('row-remove')).toHaveLength(1)
      expect(calls('row-remove')[0][0]).toBe(row)
      expect(during).toEqual([true])
      expect(document.querySelectorAll('[data-kv-row]')).toHaveLength(0)
    })
  })

  describe('Headers', () => {
    it('row-add targets the new header row; remove plays on its row', async () => {
      const user = userEvent.setup()
      renderWithProviders(<HeadersEditor tabId={TAB_ID} />)
      await user.click(screen.getByRole('button', { name: 'Add Header' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(1))
      const row = document.querySelector('[data-kv-row]')
      expect(calls('row-add')[0][0]).toBe(row)
      await user.click(screen.getByRole('button', { name: 'Remove header' }))
      expect(calls('row-remove')).toHaveLength(1)
      expect(calls('row-remove')[0][0]).toBe(row)
    })

    it('tick and untick play on the visible box (role checkbox), only for the direction taken', async () => {
      const user = userEvent.setup()
      renderWithProviders(<HeadersEditor tabId={TAB_ID} />)
      await user.click(screen.getByRole('button', { name: 'Add Header' }))
      const box = screen.getByRole('checkbox', { name: 'Enable header' })
      await user.click(box)
      expect(calls('untick')).toHaveLength(1)
      expect(calls('untick')[0][0]).toBe(box)
      expect(calls('tick')).toHaveLength(0)
      await user.click(box)
      expect(calls('tick')).toHaveLength(1)
      expect(calls('tick')[0][0]).toBe(box)
    })
  })

  describe('Form body (Fields)', () => {
    function renderForm() {
      return renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
    }

    it('row-add targets the new top-level row and never changes the body mode', async () => {
      const user = userEvent.setup()
      const before = useUIStore.getState().bodyModes[TAB_ID]
      renderForm()
      await user.click(screen.getByRole('button', { name: 'Add Row' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(1))
      const rows = document.querySelectorAll('[data-kv-row][data-kv-depth="0"]')
      expect(rows).toHaveLength(3)
      expect(calls('row-add')[0][0]).toBe(rows[2])
      expect(useUIStore.getState().bodyModes[TAB_ID]).toEqual(before)
    })

    it('tick and untick follow the box, row-remove plays on the removed row', async () => {
      const user = userEvent.setup()
      renderForm()
      const boxes = screen.getAllByRole('checkbox')
      await user.click(boxes[0])
      expect(calls('untick')).toHaveLength(1)
      expect(calls('untick')[0][0]).toBe(boxes[0])
      await user.click(boxes[1])
      expect(calls('tick')).toHaveLength(1)
      expect(calls('tick')[0][0]).toBe(boxes[1])
      const row = boxes[0].closest('[data-kv-row]')
      await user.click(screen.getByRole('button', { name: 'Remove row name' }))
      expect(calls('row-remove')).toHaveLength(1)
      expect(calls('row-remove')[0][0]).toBe(row)
    })
  })
  describe('Form body, nested rows', () => {
    it('Add field plays row-add on the new nested row, not on the parent or an older child', async () => {
      const user = userEvent.setup()
      useUIStore.setState({
        formRows: { [TAB_ID]: [{ id: 'obj', key: 'address', value: '{"city":"Cairo"}', enabled: true, literal: true }] },
      })
      renderWithProviders(<FormBodyEditor tabId={TAB_ID} dtoFields={[]} />)
      await user.click(screen.getByRole('button', { name: 'Add field to address' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(1))
      const rows = document.querySelectorAll('[data-kv-row]')
      expect(rows).toHaveLength(3)
      expect(calls('row-add')[0][0]).toBe(rows[2])
      expect(calls('row-add')[0][0]).not.toBe(rows[0])
    })
  })

  describe('x-www-form-urlencoded body', () => {
    beforeEach(() => {
      useUIStore.setState({
        urlencodedRows: { [TAB_ID]: [{ id: 'u1', key: 'q', value: 'cats', enabled: true }] },
      })
    })

    it('row-add targets the new row; tick, untick and row-remove follow the box and row', async () => {
      const user = userEvent.setup()
      renderWithProviders(<UrlencodedBodyEditor tabId={TAB_ID} />)
      await user.click(screen.getByRole('button', { name: 'Add Row' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(1))
      const rows = document.querySelectorAll('[data-kv-row]')
      expect(rows).toHaveLength(2)
      expect(calls('row-add')[0][0]).toBe(rows[1])

      const box = screen.getByRole('checkbox', { name: 'Enable row q' })
      await user.click(box)
      expect(calls('untick')[0][0]).toBe(box)
      await user.click(box)
      expect(calls('tick')[0][0]).toBe(box)
      expect(calls('tick')).toHaveLength(1)
      expect(calls('untick')).toHaveLength(1)

      await user.click(screen.getByRole('button', { name: 'Remove row q' }))
      expect(calls('row-remove')).toHaveLength(1)
      expect(calls('row-remove')[0][0]).toBe(rows[0])
    })
  })

  describe('form-data body', () => {
    beforeEach(() => {
      useUIStore.setState({
        multipartRows: { [TAB_ID]: [{ id: 'm1', key: 'title', value: 'x', enabled: true, kind: 'text' }] },
      })
    })

    it('Add text and Add file play row-add on the new row; tick, untick and row-remove follow', async () => {
      const user = userEvent.setup()
      renderWithProviders(<MultipartBodyEditor tabId={TAB_ID} />)
      await user.click(screen.getByRole('button', { name: 'Add text' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(1))
      await user.click(screen.getByRole('button', { name: 'Add file' }))
      await waitFor(() => expect(calls('row-add')).toHaveLength(2))
      const rows = document.querySelectorAll('[data-kv-row]')
      expect(rows).toHaveLength(3)
      expect(calls('row-add')[0][0]).toBe(rows[1])
      expect(calls('row-add')[1][0]).toBe(rows[2])

      const box = screen.getByRole('checkbox', { name: 'Enable row title' })
      await user.click(box)
      expect(calls('untick')[0][0]).toBe(box)
      await user.click(box)
      expect(calls('tick')[0][0]).toBe(box)

      await user.click(screen.getByRole('button', { name: 'Remove row title' }))
      expect(calls('row-remove')).toHaveLength(1)
      expect(calls('row-remove')[0][0]).toBe(rows[0])
    })
  })
})
