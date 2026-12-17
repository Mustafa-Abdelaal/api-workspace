import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { SyncSenderKit } from './SyncSenderKit'
import { buildSyncSnippets } from '@/lib/syncSenderSnippets'
import { useAuthStore } from '@/lib/authStore'
import { mockToken, mockUser } from '@/test/handlers'
import { renderWithProviders } from '@/test/renderWithProviders'
import { server } from '@/test/server'

const URL = 'http://localhost:8000/api/integrations/pms/sync'
const PROJECT_ID = '01JRTEST00000000PROJECT01'
const snippets = buildSyncSnippets(URL)

const writeTextMock = vi.fn().mockResolvedValue(undefined)

function renderKit() {
  return renderWithProviders(<SyncSenderKit projectId={PROJECT_ID} integrationKey="pms" url={URL} />)
}

function openKit() {
  const toggle = screen.getByRole('button', { name: 'Push from your pipeline' })
  fireEvent.click(toggle)
  return toggle
}

function codeBlock(): HTMLElement {
  const pre = screen.getByText((_, element) => element?.tagName === 'PRE')
  return pre
}

describe('SyncSenderKit', () => {
  beforeEach(() => {
    // jsdom exposes clipboard on the prototype as non-writable; shadow it on the instance.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: writeTextMock }, configurable: true })
    writeTextMock.mockClear()
    useAuthStore.setState({ token: mockToken, user: mockUser })
  })

  it("names one of the project's environments in the CI scripts", async () => {
    server.use(
      http.get(`http://localhost:8000/api/projects/${PROJECT_ID}/environments`, () =>
        HttpResponse.json({
          data: ['staging', 'qa'].map((name) => ({ id: name, project_id: PROJECT_ID, name, is_active: false, is_local: false })),
        }),
      ),
    )
    renderKit()
    openKit()

    fireEvent.click(screen.getByRole('tab', { name: 'GitHub Actions' }))
    await waitFor(() => expect(codeBlock().textContent).toContain('POSTBOY_ENVIRONMENT: "staging"'))

    fireEvent.click(screen.getByRole('button', { name: 'Copy GitHub Actions script' }))
    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining('POSTBOY_ENVIRONMENT: "staging"')))

    fireEvent.click(screen.getByRole('tab', { name: 'Azure Pipelines' }))
    expect(codeBlock().textContent).toContain('POSTBOY_ENVIRONMENT: "staging"')
  })

  it('is closed by default and opens with six tabs on cURL', () => {
    renderKit()

    const toggle = screen.getByRole('button', { name: 'Push from your pipeline' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()

    fireEvent.click(toggle)

    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'cURL',
      'Node',
      'Python',
      'Go',
      'GitHub Actions',
      'Azure Pipelines',
    ])
    expect(screen.getByRole('tab', { name: 'cURL' })).toHaveAttribute('aria-selected', 'true')
    expect(codeBlock().textContent).toContain(URL)
    // Keyboard users focus the element that scrolls, not its wrapper.
    expect(codeBlock()).toHaveAttribute('tabindex', '0')
  })

  it('switches the code when Python is selected and moves focus with ArrowRight', () => {
    renderKit()
    openKit()

    const python = screen.getByRole('tab', { name: 'Python' })
    fireEvent.click(python)

    expect(python).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'cURL' })).toHaveAttribute('aria-selected', 'false')
    expect(codeBlock().textContent).toContain('urllib')
    expect(codeBlock().textContent).not.toContain('curl -sS')

    python.focus()
    fireEvent.keyDown(python, { key: 'ArrowRight' })

    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Go' }))
  })

  it('copies the selected snippet to the clipboard from a button named after it', async () => {
    renderKit()
    openKit()

    fireEvent.click(screen.getByRole('button', { name: 'Copy cURL script' }))

    await waitFor(() => expect(writeTextMock).toHaveBeenCalledWith(snippets[0].code))
  })

  it('drops the copied tick when switching to another tab', async () => {
    renderKit()
    openKit()

    const curlCopy = screen.getByRole('button', { name: 'Copy cURL script' })
    fireEvent.click(curlCopy)
    await waitFor(() => expect(curlCopy.querySelector('.text-emerald-500')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('tab', { name: 'Python' }))

    const pythonCopy = screen.getByRole('button', { name: 'Copy Python script' })
    expect(pythonCopy.querySelector('.text-emerald-500')).not.toBeInTheDocument()
  })
})
