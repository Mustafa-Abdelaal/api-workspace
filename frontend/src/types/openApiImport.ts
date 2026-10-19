/** The OpenAPI import reply (`docs/source-sync.md` §4, ADR 028 §5), shared by the push and the
 *  file import. `project_id` is only on the file import's reply; `environment` is the push's
 *  (ADR 031 §1) and always `null` on the file import's. */
export type OpenApiImportStatus = 'applied' | 'unchanged' | 'dry_run' | 'refused'

export type OpenApiImportChangeKind = 'added' | 'changed' | 'removed'

export interface OpenApiImportChange {
  /** `METHOD /path/{}` — every path parameter normalized to `{}`. */
  key: string
  change: OpenApiImportChangeKind
  name: string
}

/** An endpoint sync deleted (ADR 037 §5). */
export interface SyncDeletedEndpoint {
  key: string
  name: string
}

/** A Workflow step that sync deletion unlinked from its endpoint (ADR 037 §5). */
export interface SyncDetachedStep {
  step_id: string
  label: string
  workflow_id: string
  workflow: string
  /** The deleted endpoint's `METHOD /path`. */
  endpoint: string
}

export interface OpenApiImportResult {
  status: OpenApiImportStatus
  environment: string | null
  summary: { added: number; changed: number; removed: number; unchanged: number; deleted: number; detached_steps: number }
  changes: OpenApiImportChange[]
  /** Endpoints sync deleted (ADR 037 §5); always empty for the file import, which never deletes. */
  deleted: SyncDeletedEndpoint[]
  detached_steps: SyncDetachedStep[]
  /** Set, with a 409, when a push would delete more than the safety net allows. */
  refused: { deleted: number; synced: number } | null
  /** Whether this push, as sent (including its `allow_mass_delete`), would be refused — a dry run's hint. */
  would_be_refused: boolean
  warnings: string[]
  /** The project imported into; `null` after a dry run into a new project. */
  project_id: string | null
}
