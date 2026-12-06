// A real (saved) Workflow id is a ULID; a new, unsaved Workflow tab carries a client-made
// dashed UUID. Only saved Workflows are linkable — an unsaved tab's URL stays cleared.
const WORKFLOW_ID_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isSavedWorkflowId(id: string): boolean {
  return !WORKFLOW_ID_UUID.test(id)
}