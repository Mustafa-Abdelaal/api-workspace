import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderHookWithProviders, renderWithProviders } from '@/test/renderWithProviders'
import { resetUIStore, useUIStore } from '@/lib/store'
import { ScenarioSuiteEditView } from '@/features/scenarios/components/ScenarioSuiteEditView'
import { ScenarioRunView } from '@/features/scenarios/components/ScenarioRunView'
import { useAuthStore } from '@/lib/authStore'
import { mockEndpoints, mockUser } from '@/test/handlers'
import type { Endpoint } from '@/types/endpoint'
import { dispatch } from '@/lib/requestDispatcher'
import { resetScenarioRunStore, useScenarioRunStore } from '@/stores/scenarioRunStore'
import { useRunScenarioSuite } from '@/hooks/useRunScenarioSuite'
import { buildSuitePayload, defaultForm, newStepDraft } from '@/lib/stepDraft'
import { duplicateStepAfter } from '@/lib/duplicateStepAfter'
import { adoptSavedSteps, savedStepFileRows, stepFileRowId } from '@/lib/stepFileRows'
import { getPickedFile, setPickedFile } from '@/lib/multipartFiles'
import { newBinaryRow, newMultipartRow } from '@/lib/multipartBody'
import { StepFileBody } from '@/features/scenarios/components/StepFileBody'
import type { ScenarioStep, ScenarioSuite } from '@/types/scenario'

vi.mock('@/lib/requestDispatcher', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/requestDispatcher')>()),
  dispatch: vi.fn(),
}))

const file = new File(['abc'], 'avatar.png', { type: 'image/png' })

function savedStep(id: string, patch: Partial<ScenarioStep>): ScenarioStep {
  return {
    id,
    scenario_suite_id: 'suite-files',
    path_params: null,
    endpoint_id: null,
    sort_order: 0,
    label: 'Upload',
    method: 'POST',
    url: 'https://api.example.com/upload',
    headers: null,
    body: null,
    assertions: null,
    extract: null,
    thread_count: null,
    delay_ms: null,
    auth_type: null,
    auth_config: null,
    blocking: true,
    enabled: true,
    auth_login_id: null,
    endpoint_private_to: null,
    detached_from: null,
    detached_dismissed_by_name: null,
    detached_dismissed_at: null,
    created_at: '',
    updated_at: '',
    ...patch,
  }
}

function suiteOf(steps: ScenarioStep[]): ScenarioSuite {
  return {
    id: 'suite-files',
    project_id: 'proj-1',
    created_by: 'user-1',
    name: 'Uploads',
    description: null,
    thread_count: 2,
    delay_ms: 0,
    steps,
    created_at: '',
    updated_at: '',
  }
}

const parts = [
  { key: 'note', type: 'text', value: 'hi', enabled: true },
  { key: 'avatar', type: 'file', file_name: 'avatar.png', enabled: true },
]
const multipartStep = (id: string) => savedStep(id, { body_mode: 'multipart', body: parts })

describe('a step\'s Form-data and Binary draft', () => {
  it('saves names only, reads them back and keeps the row ids', () => {
    const suite = suiteOf([multipartStep('s1'), savedStep('s2', { body_mode: 'binary', body: { file_name: 'a.bin' } }), savedStep('s3', { body: { a: 1 } })])
    const form = defaultForm(suite)

    expect(form.steps.map((s) => s.bodyMode)).toEqual(['multipart', 'binary', 'form'])
    expect(form.steps[0].multipartRows.map((r) => r.id)).toEqual(['s1:0', 's1:1'])
    expect(defaultForm(suite).steps[1].multipartRows[0].id).toBe(stepFileRowId('s2', 'binary'))

    const built = buildSuitePayload(form)
    if (!('payload' in built)) throw new Error(built.error)
    expect(built.payload.steps[0]).toMatchObject({ body_mode: 'multipart', body: parts })
    expect(built.payload.steps[1]).toMatchObject({ body_mode: 'binary', body: { file_name: 'a.bin' } })
    expect(built.payload.steps[2]).not.toHaveProperty('body_mode')
  })

  it('duplicates a step with its picked file under new row ids', () => {
    const row = { ...newMultipartRow('file'), key: 'avatar' }
    setPickedFile(row.id, file)
    const [original, copy] = duplicateStepAfter([{ ...newStepDraft(), key: 'k', bodyMode: 'multipart', multipartRows: [row] }], 'k')

    expect(copy.multipartRows[0].id).not.toBe(original.multipartRows[0].id)
    expect(getPickedFile(copy.multipartRows[0].id)).toBe(file)
    expect(getPickedFile(row.id)).toBe(file)
  })

  it('gives the draft the saved ids, with the picked file under them and still under the old ones', () => {
    const row = newBinaryRow('avatar.png')
    setPickedFile(row.id, file)
    const sent = [{ ...newStepDraft(), key: 'k', bodyMode: 'binary' as const, multipartRows: [row] }]
    const draft = { form: { ...defaultForm(), steps: sent }, dryRunResults: {}, fieldTouched: {}, collapsedKeys: ['k'], noExampleHint: { k: true } }
    const adopted = adoptSavedSteps(draft, sent, [{ id: 'new-1' }])

    const savedId = savedStepFileRows(savedStep('new-1', { body_mode: 'binary' }))[0].id
    expect(adopted.form.steps[0]).toMatchObject({ key: 'new-1', multipartRows: [{ id: savedId }] })
    expect(adopted).toMatchObject({ collapsedKeys: ['new-1'], noExampleHint: { 'new-1': true } })
    expect(getPickedFile(savedId)).toBe(file)
    expect(getPickedFile(row.id)).toBe(file)
  })

  it('picks a file on the step', () => {
    const row = { ...newMultipartRow('file'), key: 'avatar' }
    const onUpdate = vi.fn()
    renderWithProviders(
      <StepFileBody step={{ bodyMode: 'multipart', multipartRows: [row], headers: [] }} onUpdate={onUpdate} suggestions={[]} disabled={false} />,
    )
    fireEvent.change(screen.getByLabelText('File for avatar'), { target: { files: [file] } })

    expect(getPickedFile(row.id)).toBe(file)
    expect(onUpdate).toHaveBeenCalledWith({ multipartRows: [{ ...row, fileName: 'avatar.png', fileSize: 3 }] })
  })
})

function resetRuns() {
  resetUIStore()
  resetScenarioRunStore()
  useAuthStore.setState({ token: 'valid-token', user: mockUser })
  vi.mocked(dispatch).mockReset()
  vi.mocked(dispatch).mockResolvedValue({
    response: { status: 200, statusText: 'OK', headers: {}, body: '{}', duration: 1, size: 2 },
  } as unknown as Awaited<ReturnType<typeof dispatch>>)
}

function renderEdit(suite: ScenarioSuite, onSaved = vi.fn()) {
  return renderWithProviders(<ScenarioSuiteEditView tabId={suite.id} projectId={suite.project_id} suite={suite} onSaved={onSaved} />)
}

const bodyTab = (name: string) => within(screen.getByRole('tablist', { name: 'Body input mode' })).getByRole('tab', { name })

describe('a step\'s files on screen', () => {
  beforeEach(resetRuns)

  it('switches a step\'s Body to Form-data and to Binary', () => {
    renderEdit(suiteOf([savedStep('tabs-1', { body: { a: 1 } })]))
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))

    fireEvent.click(bodyTab('Form-data'))
    expect(bodyTab('Form-data')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Add file' })).toBeInTheDocument()

    fireEvent.click(bodyTab('Binary'))
    expect(bodyTab('Binary')).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByLabelText('Body file')).toBeInTheDocument()
  })

  it.each([
    ['a list typed over the fields', { body: { a: 1 } }, '[1,2]'],
    ['a number too long for the fields', {}, '{"id":12345678901234567890}'],
  ])('keeps Raw text through Form-data and Binary: %s', (_name, patch, text) => {
    renderEdit(suiteOf([savedStep('raw-1', patch)]))
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
    const draftStep = () => useUIStore.getState().scenarioDrafts['suite-files'].form.steps[0]

    for (const mode of ['Form-data', 'Binary']) {
      fireEvent.click(bodyTab('Raw'))
      act(() => {
        useUIStore.getState().updateScenarioDraft('suite-files', (d) => ({
          ...d,
          form: { ...d.form, steps: d.form.steps.map((s) => ({ ...s, bodyText: text })) },
        }))
      })
      fireEvent.click(bodyTab(mode))
      fireEvent.click(bodyTab('Raw'))

      expect(draftStep().bodyText).toBe(text)
    }
  })

  it('starts an empty Form-data list with the Fields as Text rows, Raw edits included', () => {
    renderEdit(suiteOf([savedStep('seed-1', { body: { name: 'Ann' } })]))
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
    fireEvent.click(bodyTab('Raw'))
    act(() => {
      useUIStore.getState().updateScenarioDraft('suite-files', (d) => ({
        ...d,
        form: { ...d.form, steps: d.form.steps.map((s) => ({ ...s, bodyText: '{"name":"Ann","age":3}' })) },
      }))
    })
    fireEvent.click(bodyTab('Form-data'))

    expect(useUIStore.getState().scenarioDrafts['suite-files'].form.steps[0].multipartRows).toMatchObject([
      { kind: 'text', key: 'name', value: 'Ann', enabled: true },
      { kind: 'text', key: 'age', value: '3', enabled: true },
    ])
  })

  it('seeds no rounded rows going Raw, Binary, then Form-data with a long number', () => {
    renderEdit(suiteOf([savedStep('long-1', {})]))
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
    fireEvent.click(bodyTab('Raw'))
    act(() => {
      useUIStore.getState().updateScenarioDraft('suite-files', (d) => ({
        ...d,
        form: { ...d.form, steps: d.form.steps.map((s) => ({ ...s, bodyText: '{"id":12345678901234567890}' })) },
      }))
    })
    fireEvent.click(bodyTab('Binary'))
    fireEvent.click(bodyTab('Form-data'))

    const rows = useUIStore.getState().scenarioDrafts['suite-files'].form.steps[0].multipartRows
    expect(rows.filter((r) => r.kind !== 'binary')).toEqual([])
  })

  it.each([
    ['a File row', multipartStep('name-1'), 'File for avatar'],
    ['the Binary body', savedStep('name-2', { body_mode: 'binary', body: { file_name: 'old.png' } }), 'Body file'],
  ])('does not call a newly picked file name on %s an unsaved edit on Run', (_name, step, label) => {
    const suite = suiteOf([step])
    const edit = renderEdit(suite)
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
    fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(['x'], 'other.png')] } })
    edit.unmount()

    renderWithProviders(<ScenarioRunView suite={suite} />)
    expect(screen.queryByText(/has unsaved edits/)).not.toBeInTheDocument()
    act(() => {
      useUIStore.getState().updateScenarioDraft('suite-files', (d) => ({ ...d, form: { ...d.form, name: 'Renamed' } }))
    })
    expect(screen.getByText(/has unsaved edits/)).toBeInTheDocument()
  })

  it('marks a closed step that is short of a file', () => {
    renderEdit(suiteOf([multipartStep('mark-1')]))

    expect(screen.getByText('Needs attention: Choose the file again before sending: avatar')).toBeInTheDocument()
  })

  it('moves a picked file to the saved ids when the view closed before the save answered', async () => {
    let answer = () => {}
    const held = new Promise<void>((resolve) => { answer = resolve })
    server.use(http.all('*/scenario-suites/suite-files', async () => {
      await held
      return HttpResponse.json({ data: suiteOf([multipartStep('late-1')]) })
    }))
    setPickedFile(stepFileRowId('late-0', 1), file)
    const view = renderEdit(suiteOf([multipartStep('late-0')]))
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByRole('button', { name: 'Saving…' })
    view.unmount()
    answer()

    await waitFor(() => expect(useUIStore.getState().scenarioDrafts['suite-files'].form.steps[0].key).toBe('late-1'))
    expect(getPickedFile(stepFileRowId('late-1', 1))).toBe(file)
  })

  it('refuses a step\'s own Send while its file is missing', async () => {
    renderEdit(suiteOf([multipartStep('send-1')]))
    fireEvent.click(screen.getByRole('button', { name: 'Send step 1' }))

    // The closed card carries the same message as its "Needs attention" text, so name the Send's own.
    expect(await screen.findByText(/send failed: Choose the file again before sending: avatar/)).toBeInTheDocument()
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('keeps the picked file through a save, back into Edit, another save and the Run', async () => {
    let saves = 0
    server.use(http.all('*/scenario-suites/suite-files', () => HttpResponse.json({ data: suiteOf([multipartStep(`n${++saves}`)]) })))
    const onSaved = vi.fn()
    const save = async () => {
      const calls = onSaved.mock.calls.length
      fireEvent.click(screen.getByRole('button', { name: 'Save' }))
      await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(calls + 1))
      return onSaved.mock.calls[calls][0] as ScenarioSuite
    }

    const first = renderEdit(suiteOf([multipartStep('rt-0')]), onSaved)
    fireEvent.click(screen.getByRole('button', { name: 'Expand step 1' }))
    fireEvent.change(screen.getByLabelText('File for avatar'), { target: { files: [file] } })
    const once = await save()
    first.unmount()

    renderEdit(once, onSaved)
    expect(screen.getByRole('button', { name: 'Collapse step 1' })).toBeInTheDocument()
    expect(useUIStore.getState().scenarioDrafts['suite-files'].form.steps[0].multipartRows.map((r) => r.id)).toEqual(['n1:0', 'n1:1'])
    fireEvent.click(screen.getByRole('button', { name: 'Send step 1' }))
    await waitFor(() => expect(dispatch).toHaveBeenCalledTimes(1))
    const twice = await save()

    vi.mocked(dispatch).mockClear()
    const { result } = renderHookWithProviders(() => useRunScenarioSuite(twice))
    await act(async () => { await result.current.execute() })
    expect(dispatch).toHaveBeenCalledTimes(2)
  })

  it('offers Open Edit on a Run blocked by a missing file, and opens Edit', async () => {
    renderWithProviders(<ScenarioRunView suite={suiteOf([multipartStep('open-1')])} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    fireEvent.click(await screen.findByRole('button', { name: 'Open Edit' }))

    expect(useUIStore.getState().activeScenarioTabViewMode['suite-files']).toBe('edit')
  })

  it('drops the missing-file banner once the file is picked and Run is reopened', async () => {
    const suite = suiteOf([multipartStep('live-1')])
    const first = renderWithProviders(<ScenarioRunView suite={suite} />)
    fireEvent.click(screen.getByRole('button', { name: /^run$/i }))
    expect(await screen.findByText(/Run blocked — step 1 \(Upload\)/)).toBeInTheDocument()
    first.unmount()

    setPickedFile(stepFileRowId('live-1', 1), file)
    renderWithProviders(<ScenarioRunView suite={suite} />)

    expect(screen.queryByText(/Run blocked/)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open Edit' })).not.toBeInTheDocument()
    expect(screen.getByText(/Click Run to fire/)).toBeInTheDocument()
  })

  it('offers no Open Edit when something else blocked the Run', () => {
    renderWithProviders(<ScenarioRunView suite={suiteOf([multipartStep('open-2')])} />)
    act(() => { useScenarioRunStore.getState().blockRun('suite-files', [], 'the token request failed') })

    expect(screen.getByText(/Run blocked — the token request failed/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Open Edit' })).not.toBeInTheDocument()
  })
})

describe('a step made from an endpoint with files', () => {
  beforeEach(resetRuns)

  // What Make Workflow and Add to Workflow do: seed a new tab with the endpoint itself.
  async function makeWorkflow(patch: Partial<Endpoint>) {
    const endpoint = { ...mockEndpoints[1], id: 'ep-files', ...patch }
    const tabId = `make-${patch.body_mode}`
    useUIStore.getState().setPendingScenarioSeed(tabId, { initialEndpoints: [endpoint] })
    renderWithProviders(<ScenarioSuiteEditView tabId={tabId} projectId={endpoint.project_id} onSaved={vi.fn()} />)
    await waitFor(() => expect(useUIStore.getState().scenarioDrafts[tabId].noExampleHint).not.toEqual({}))
    return useUIStore.getState().scenarioDrafts[tabId].form.steps[0]
  }

  it('copies the File and Text rows, ahead of an Example\'s JSON body', async () => {
    server.use(http.get('*/endpoints/ep-files/examples', () =>
      HttpResponse.json({ data: [{ id: 'ex-1', order: 0, request_headers: null, request_query_params: null, request_body: { note: 'old' } }] }),
    ))
    const step = await makeWorkflow({ body_mode: 'multipart', body: JSON.stringify(parts) })

    expect(step.bodyMode).toBe('multipart')
    expect(step.multipartRows).toMatchObject([
      { kind: 'text', key: 'note', value: 'hi' },
      { kind: 'file', key: 'avatar', fileName: 'avatar.png' },
    ])
    expect(step.bodyRows).toEqual([])
  })

  it('takes a Binary endpoint\'s body as Binary', async () => {
    server.use(http.get('*/endpoints/ep-files/examples', () => HttpResponse.json({ data: [] })))
    const step = await makeWorkflow({ body_mode: 'binary', body: JSON.stringify({ file_name: 'a.bin' }) })

    expect(step.bodyMode).toBe('binary')
    expect(step.multipartRows).toMatchObject([{ kind: 'binary', fileName: 'a.bin' }])
  })
})

describe('running steps with files', () => {
  beforeEach(resetRuns)

  it('sends the picked file on every thread', async () => {
    setPickedFile(stepFileRowId('run-1', 1), file)
    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suiteOf([multipartStep('run-1')])))
    await act(async () => { await result.current.execute() })

    expect(dispatch).toHaveBeenCalledTimes(2)
    expect(vi.mocked(dispatch).mock.calls[0][0].multipart).toEqual([
      { name: 'note', kind: 'text', value: 'hi' },
      { name: 'avatar', kind: 'file', fileId: 'run-1:1', fileName: 'avatar.png', size: 3 },
    ])
  })

  it('sends nothing at all while a later step is short of a file', async () => {
    const first = savedStep('get-1', { method: 'GET', label: 'List' })
    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suiteOf([first, multipartStep('run-2')])))
    await act(async () => { await result.current.execute() })

    expect(dispatch).not.toHaveBeenCalled()
    expect(useScenarioRunStore.getState().runs['suite-files']).toMatchObject({
      status: 'blocked',
      blockReason: 'step 2 (Upload): Choose the file again before sending: avatar',
    })
  })

  it('names the Binary body when its file is missing', async () => {
    const { result } = renderHookWithProviders(() => useRunScenarioSuite(suiteOf([savedStep('bin-1', { body_mode: 'binary' })])))
    await act(async () => { await result.current.execute() })

    expect(dispatch).not.toHaveBeenCalled()
    expect(useScenarioRunStore.getState().runs['suite-files']?.blockReason).toBe('step 1 (Upload): Choose a file for the Binary body before sending')
  })
})
