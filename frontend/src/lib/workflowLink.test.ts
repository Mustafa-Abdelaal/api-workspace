import { describe, expect, it, beforeEach } from 'vitest'
import { useUIStore, resetUIStore } from '@/lib/store'
import type { WorkspaceTab } from '@/lib/store'
import { mockScenarioSuites } from '@/test/handlers'
import { isSavedWorkflowId, workflowLinkQuery, openWorkflowFromLink } from './workflowLink'

const suite = mockScenarioSuites[0]
const projectId = suite.project_id
const runId = 'run-1'

function scenarioTab(overrides: Partial<WorkspaceTab> = {}): WorkspaceTab {
  return { type: 'scenario', id: suite.id, endpointId: '', projectId, ...overrides }
}

beforeEach(() => {
  resetUIStore()
})

describe('isSavedWorkflowId', () => {
  it('treats a real suite id as saved and a random uuid as unsaved', () => {
    expect(isSavedWorkflowId(suite.id)).toBe(true)
    expect(isSavedWorkflowId(crypto.randomUUID())).toBe(false)
  })
})

describe('workflowLinkQuery', () => {
  const tab = scenarioTab()

  it('renders p=&w= for a saved Workflow tab in edit mode', () => {
    expect(workflowLinkQuery(tab, 'edit', null)).toBe(`p=${projectId}&w=${suite.id}`)
  })

  it('adds &run= in run mode with a linked run', () => {
    expect(workflowLinkQuery(tab, 'run', runId)).toBe(`p=${projectId}&w=${suite.id}&run=${runId}`)
  })

  it('omits run= in edit mode even when a linked run is set', () => {
    expect(workflowLinkQuery(tab, 'edit', runId)).toBe(`p=${projectId}&w=${suite.id}`)
  })

  it('returns null for an endpoint tab', () => {
    expect(workflowLinkQuery({ type: 'endpoint', id: 'e1', endpointId: 'e1', projectId }, 'run', runId)).toBeNull()
  })

  it('returns null for an unsaved Workflow tab (a uuid id)', () => {
    expect(workflowLinkQuery(scenarioTab({ id: crypto.randomUUID() }), 'edit', null)).toBeNull()
  })
})

describe('openWorkflowFromLink', () => {
  it('opens the scenario tab, selects the project, and links nothing with p+w', () => {
    const params = new URLSearchParams({ p: projectId, w: suite.id })
    expect(openWorkflowFromLink(params)).toBe(true)

    const state = useUIStore.getState()
    expect(state.selectedProjectId).toBe(projectId)
    expect(state.openTabs).toContainEqual({ type: 'scenario', id: suite.id, endpointId: '', projectId })
    expect(state.activeTabId).toBe(suite.id)
    expect(state.scenarioLinkedRunId[suite.id]).toBeUndefined()
    expect(state.activeScenarioTabViewMode[suite.id]).toBeUndefined()
  })

  it('switches to Run view and records the linked run when run= is present', () => {
    const params = new URLSearchParams({ p: projectId, w: suite.id, run: runId })
    expect(openWorkflowFromLink(params)).toBe(true)

    const state = useUIStore.getState()
    expect(state.activeScenarioTabViewMode[suite.id]).toBe('run')
    expect(state.scenarioLinkedRunId[suite.id]).toBe(runId)
  })

  it('closing the Workflow tab keeps the linked run set (reopening re-adds &run= deliberately)', () => {
    const params = new URLSearchParams({ p: projectId, w: suite.id, run: runId })
    expect(openWorkflowFromLink(params)).toBe(true)

    useUIStore.getState().closeTab(suite.id)

    const state = useUIStore.getState()
    expect(state.openTabs.some((t) => t.id === suite.id)).toBe(false)
    expect(state.scenarioLinkedRunId[suite.id]).toBe(runId)
  })

  it('returns false and opens nothing with only p+e, only p, or only w', () => {
    expect(openWorkflowFromLink(new URLSearchParams({ p: projectId, e: 'some-endpoint' }))).toBe(false)
    expect(openWorkflowFromLink(new URLSearchParams({ p: projectId }))).toBe(false)
    expect(openWorkflowFromLink(new URLSearchParams({ w: suite.id }))).toBe(false)

    expect(useUIStore.getState().openTabs).toHaveLength(0)
    expect(useUIStore.getState().activeTabId).toBeNull()
  })
})
