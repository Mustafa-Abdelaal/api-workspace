import { waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders } from '@/test/renderWithProviders'
import { useServerHealth } from './useServerHealth'

const API = 'http://localhost:8000/api'

describe('useServerHealth', () => {
  it('resolves to success when /health returns 200', async () => {
    const { result } = renderHookWithProviders(() => useServerHealth())
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(result.current.data).toMatchObject({ status: 'ok' })
  })

  it('resolves to error when /health returns a non-200 status', async () => {
    server.use(
      http.get(`${API}/health`, () =>
        HttpResponse.json({ status: 'error' }, { status: 503 }),
      ),
    )
    const { result } = renderHookWithProviders(() => useServerHealth())
    await waitFor(() => expect(result.current.isError).toBe(true))
  })

  it('starts in pending state before the request resolves', async () => {
    let resolve!: () => void
    const gate = new Promise<void>((r) => { resolve = r })
    server.use(
      http.get(`${API}/health`, async () => {
        await gate
        return HttpResponse.json({ status: 'ok', timestamp: '2026-01-01T00:00:00.000000Z' })
      }),
    )
    const { result } = renderHookWithProviders(() => useServerHealth())
    expect(result.current.isPending).toBe(true)
    resolve()
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
  })
})
