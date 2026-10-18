import { describe, it, expect } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { EnvironmentComparisonDialog } from './EnvironmentComparisonDialog'
import type { Environment, EnvironmentVariable } from '@/types/variable'

const API = 'http://localhost:8000/api'

function makeEnv(id: string, name: string): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

function makeEnvVar(id: string, key: string, value: string | null): EnvironmentVariable {
  return { id, environment_id: 'env-1', key, value, created_at: '', updated_at: '' }
}

const ENVIRONMENTS = [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')]

function renderDialog(environments = ENVIRONMENTS, open = true) {
  return renderWithProviders(
    <EnvironmentComparisonDialog environments={environments} open={open} onOpenChange={() => {}} />,
  )
}

describe('EnvironmentComparisonDialog', () => {
  // ── Happy path ──────────────────────────────────────────────────────────────

  it('renders one column per environment with a key row for each variable', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'baseUrl', 'http://localhost')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v2', 'baseUrl', 'https://staging.example.com')] }),
      ),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('http://localhost')).toBeInTheDocument())
    expect(screen.getByRole('columnheader', { name: 'Local' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Staging' })).toBeInTheDocument()
    expect(screen.getByText('https://staging.example.com')).toBeInTheDocument()
  })

  it('flags a key with a divergence dot when defined differently across environments', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'baseUrl', 'http://localhost')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v2', 'baseUrl', 'https://staging.example.com')] }),
      ),
    )
    renderDialog()

    await waitFor(() =>
      expect(screen.getByLabelText('Values differ across environments')).toBeInTheDocument(),
    )
  })

  it('does not flag a key that is simply missing from some environments', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'onlyInLocal', 'x')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('onlyInLocal')).toBeInTheDocument())
    expect(screen.queryByLabelText('Values differ across environments')).not.toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
  })

  it('does not flag a key with the same value in every environment', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'apiVersion', 'v2')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v2', 'apiVersion', 'v2')] }),
      ),
    )
    renderDialog()

    await waitFor(() => expect(screen.getAllByText('v2')).toHaveLength(2))
    expect(screen.queryByLabelText('Values differ across environments')).not.toBeInTheDocument()
  })

  // ── Secret masking ────────────────────────────────────────────────────────

  it('masks a secret-like key by default and reveals it on toggle', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'authToken', 'abc123secret')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('authToken')).toBeInTheDocument())
    expect(screen.queryByText('abc123secret')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reveal secret values' }))
    expect(screen.getByText('abc123secret')).toBeInTheDocument()
  })

  it('does not show a reveal toggle when no variable key looks secret-like', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'baseUrl', 'http://localhost')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('baseUrl')).toBeInTheDocument())
    expect(screen.queryByRole('button', { name: 'Reveal secret values' })).not.toBeInTheDocument()
  })

  // ── Empty / loading states ────────────────────────────────────────────────

  it('shows an empty-state message when no environment has any variables', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() =>
      expect(screen.getByText('No variables defined in any environment yet.')).toBeInTheDocument(),
    )
  })

  it('does not fetch any environment variables while closed', () => {
    let called = false
    server.use(
      http.get(`${API}/environments/env-1/variables`, () => {
        called = true
        return HttpResponse.json({ data: [] })
      }),
    )
    renderDialog(ENVIRONMENTS, false)
    expect(called).toBe(false)
  })

  // ── Boundary: empty value vs. missing value ──────────────────────────────

  it('renders "(empty)" for a variable explicitly set to an empty string, distinct from "—" for missing', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'flag', '')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('flag')).toBeInTheDocument())
    const row = screen.getByText('flag').closest('tr')!
    expect(within(row).getByText('(empty)')).toBeInTheDocument()
    expect(within(row).getByText('—')).toBeInTheDocument()
  })
})
