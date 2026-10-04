/** The OpenAPI import reply (`docs/source-sync.md` §4, ADR 028 §5), shared by the push and the
 *  file import. `project_id` is only on the file import's reply; `environment` is the push's
 *  (ADR 031 §1) and always `null` on the file import's. */
export type OpenApiImportStatus = 'applied' | 'unchanged' | 'dry_run'

export type OpenApiImportChangeKind = 'added' | 'changed' | 'removed'

export interface OpenApiImportChange {
  /** `METHOD /path/{}` — every path parameter normalized to `{}`. */
  key: string
  change: OpenApiImportChangeKind
  name: string
}

export interface OpenApiImportResult {
  status: OpenApiImportStatus
  environment: string | null
  summary: { added: number; changed: number; removed: number; unchanged: number }
  changes: OpenApiImportChange[]
  warnings: string[]
  /** The project imported into; `null` after a dry run into a new project. */
  project_id: string | null
}
