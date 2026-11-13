import { describe, it, expect, beforeEach } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { EnvironmentComparisonDialog } from './EnvironmentComparisonDialog'
import type { Environment, EnvironmentVariable, ProjectVariable } from '@/types/variable'

const API = 'http://localhost:8000/api'

function makeEnv(id: string, name: string): Environment {
  return { id, project_id: 'proj-1', name, is_active: false, is_local: false, expires_at: null, created_at: '', updated_at: '' }
}

function makeEnvVar(id: string, key: string, value: string | null): EnvironmentVariable {
  return { id, environment_id: 'env-1', key, value, created_at: '', updated_at: '' }
}

function makeProjectVar(id: string, key: string, value: string | null): ProjectVariable {
  return { id, project_id: 'proj-1', key, value, created_at: '', updated_at: '' }
}

const ENVIRONMENTS = [makeEnv('env-1', 'Local'), makeEnv('env-2', 'Staging')]

function renderDialog(environments = ENVIRONMENTS, open = true, projectId = 'proj-1') {
  return renderWithProviders(
    <EnvironmentComparisonDialog environments={environments} projectId={projectId} open={open} onOpenChange={() => {}} />,
  )
}

describe('EnvironmentComparisonDialog', () => {
  beforeEach(() => {
    // Existing tests don't set project variables; serve an empty list so they keep their meaning.
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () => HttpResponse.json({ data: [] })),
    )
  })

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
    expect(screen.getByRole('columnheader', { name: 'Project default' })).toBeInTheDocument()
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
    const row = screen.getByText('onlyInLocal').closest('tr')!
    const cells = row.querySelectorAll('td')
    // Staging column (index 3) should show "—" for missing
    expect(within(cells[3]).getByText('—')).toBeInTheDocument()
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

  it('gives the header room beside the close button and widens the dialog', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'baseUrl', 'http://localhost')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('baseUrl')).toBeInTheDocument())
    expect(screen.getByRole('dialog').className).toContain('sm:max-w-[min(90vw,72rem)]')
    expect(screen.getByText('Compare Environments').parentElement).toHaveClass('pr-9')
  })

  it('shows a long value in full as the cell tooltip', async () => {
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'endpoint', 'https://api.staging.example.com/v2/very/long/path/that/gets/cut')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    const longValue = 'https://api.staging.example.com/v2/very/long/path/that/gets/cut'
    await waitFor(() => expect(screen.getByText(longValue)).toBeInTheDocument())

    expect(screen.getByText(longValue)).toHaveAttribute('title', longValue)
    const cell = screen.getByText(longValue).closest('td')!
    expect(cell.firstElementChild).toHaveClass('max-w-64')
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

  it('keeps a secret value out of the tooltip until revealed', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'authToken', 'abc123secret')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    // maskValue: one dot per character, capped at 16 — 'abc123secret' is 12 chars, so 12 dots.
    const masked = '••••••••••••'
    await waitFor(() => expect(screen.getByText('authToken')).toBeInTheDocument())
    const row = screen.getByText('authToken').closest('tr')!
    const cells = row.querySelectorAll('td')
    // Local column (index 2) holds the masked value; no cell carries the raw value's title while masked.
    expect(within(cells[2]).getByText((content) => content === masked)).not.toHaveAttribute('title')
    expect(document.querySelector('[title="abc123secret"]')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Reveal secret values' }))
    expect(screen.getByText('abc123secret')).toHaveAttribute('title', 'abc123secret')
  })

  it('masks a key switched to Secret whatever its name, and shows one switched to not secret (VAR-SECRET-FLAG)', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [
          { ...makeEnvVar('v1', 'pin', '482913'), is_secret: true },
          { ...makeEnvVar('v2', 'authorId', 'author-77'), is_secret: false },
        ] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('author-77')).toBeInTheDocument())
    expect(screen.queryByText('482913')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reveal secret values' }))
    expect(screen.getByText('482913')).toBeInTheDocument()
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
    const cells = row.querySelectorAll('td')
    // Local column (index 2) should show "(empty)"
    expect(within(cells[2]).getByText('(empty)')).toBeInTheDocument()
    // Staging column (index 3) should show "—" for missing
    expect(within(cells[3]).getByText('—')).toBeInTheDocument()
  })

  // ── Project default column (UX-project-variable-copies-d) ────────────────

  it('shows a Project default column with the project value', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'region', 'eu')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByRole('columnheader', { name: 'Project default' })).toBeInTheDocument())
    const row = screen.getByText('region').closest('tr')!
    const cells = row.querySelectorAll('td')
    // Project default column (index 1)
    expect(within(cells[1]).getByText('eu')).toBeInTheDocument()
  })

  it('an environment that does not set a project variable shows the default, labelled default', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'region', 'eu')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'region', null)] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('region')).toBeInTheDocument())
    const row = screen.getByText('region').closest('tr')!
    const cells = row.querySelectorAll('td')
    // Column 2 = Project default (index 1), column 3 = Local (index 2), column 4 = Staging (index 3)
    expect(within(cells[1]).getByText('eu')).toBeInTheDocument()
    expect(within(cells[2]).getByText('eu')).toBeInTheDocument()
    expect(within(cells[2]).getByText('default')).toBeInTheDocument()
    expect(within(cells[3]).getByText('eu')).toBeInTheDocument()
    expect(within(cells[3]).getByText('default')).toBeInTheDocument()
    // No divergence dot when both use the default
    expect(screen.queryByLabelText('Values differ across environments')).not.toBeInTheDocument()
  })

  it('an environment with its own value is marked custom', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'region', 'eu')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'region', null)] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v2', 'region', 'us')] }),
      ),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('region')).toBeInTheDocument())
    const row = screen.getByText('region').closest('tr')!
    const cells = row.querySelectorAll('td')
    // Local uses default
    expect(within(cells[2]).getByText('eu')).toBeInTheDocument()
    expect(within(cells[2]).getByText('default')).toBeInTheDocument()
    // Staging has custom value
    expect(within(cells[3]).getByText('us')).toBeInTheDocument()
    expect(within(cells[3]).getByText('custom')).toBeInTheDocument()
  })

  it('the difference dot compares effective values: dot present when env-1 default, env-2 custom', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'region', 'eu')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'region', null)] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v2', 'region', 'us')] }),
      ),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('region')).toBeInTheDocument())
    expect(screen.getByLabelText('Values differ across environments')).toBeInTheDocument()
  })

  it('the difference dot compares effective values: no dot when env-1 custom equals default, env-2 default', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'region', 'eu')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'region', 'eu')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v2', 'region', '')] }),
      ),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('region')).toBeInTheDocument())
    expect(screen.queryByLabelText('Values differ across environments')).not.toBeInTheDocument()
  })

  it('masks a secret-like project default until revealed', async () => {
    const user = userEvent.setup()
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'api_token', 'abc123')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('api_token')).toBeInTheDocument())
    const row = screen.getByText('api_token').closest('tr')!
    const cells = row.querySelectorAll('td')
    // Project default column (index 1) masked
    expect(within(cells[1]).getByText('••••••')).toBeInTheDocument()
    expect(screen.queryByText('abc123')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Reveal secret values' }))
    // After reveal, all cells should show the value
    expect(within(cells[1]).getByText('abc123')).toBeInTheDocument()
    expect(within(cells[2]).getByText('abc123')).toBeInTheDocument()
    expect(within(cells[3]).getByText('abc123')).toBeInTheDocument()
  })

  it('lists a project variable no environment has', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'region', 'eu')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () => HttpResponse.json({ data: [] })),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('region')).toBeInTheDocument())
    expect(screen.queryByText('No variables defined in any environment yet.')).not.toBeInTheDocument()
    const cells = screen.getByText('region').closest('tr')!.querySelectorAll('td')
    expect(within(cells[1]).getByText('eu')).toBeInTheDocument()
    expect(within(cells[2]).getByText('default')).toBeInTheDocument()
    expect(within(cells[3]).getByText('default')).toBeInTheDocument()
  })

  it('an environment value of 0 on a project key is custom, not the default', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () =>
        HttpResponse.json({ data: [makeProjectVar('pv1', 'retries', '3')] }),
      ),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'retries', '0')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    await waitFor(() => expect(screen.getByText('retries')).toBeInTheDocument())
    const cells = screen.getByText('retries').closest('tr')!.querySelectorAll('td')
    expect(within(cells[2]).getByText('0')).toBeInTheDocument()
    expect(within(cells[2]).getByText('custom')).toBeInTheDocument()
    expect(within(cells[3]).getByText('3')).toBeInTheDocument()
    expect(within(cells[3]).getByText('default')).toBeInTheDocument()
  })

  it('says so when the project variables fail to load instead of showing a misleading table', async () => {
    server.use(
      http.get(`${API}/projects/proj-1/variables`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
      http.get(`${API}/environments/env-1/variables`, () =>
        HttpResponse.json({ data: [makeEnvVar('v1', 'region', 'us')] }),
      ),
      http.get(`${API}/environments/env-2/variables`, () => HttpResponse.json({ data: [] })),
    )
    renderDialog()

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load all the variables")
    expect(screen.queryByRole('columnheader', { name: 'Project default' })).not.toBeInTheDocument()
  })
})
