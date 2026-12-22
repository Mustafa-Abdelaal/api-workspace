import { BODY_METHODS } from '@/lib/constants'
import {
  CHOOSE_BINARY_FILE_MESSAGE,
  binaryRowOf,
  chooseFileMessage,
  filesToChooseAgain,
  parseBinaryBody,
  parseMultipartRows,
} from '@/lib/multipartBody'
import { getPickedFile, setPickedFile } from '@/lib/multipartFiles'
import type { MultipartRow } from '@/types/request'
import type { ScenarioStep } from '@/types/scenario'
import type { StepDraft } from '@/lib/stepDraft'
import type { ScenarioSuiteDraft } from '@/lib/store'

/**
 * The Form-data and Binary rows of a Workflow step (UX-workflow-file-upload). The file is picked on the
 * step and held in memory under its row's id (`lib/multipartFiles.ts`); the server keeps names only. A saved
 * step's rows carry no ids, and a save re-creates every step, so a saved row's id is the step's own id and
 * its place: the Edit view, the Run and the Check all find the same file under it.
 */
export function stepFileRowId(stepId: string, at: number | 'binary'): string {
  return `${stepId}:${at}`
}

/** The rows of a saved step's Form-data or Binary body, with the ids a picked file is found under; none
 * for a step that sends a JSON body. */
export function savedStepFileRows(step: Pick<ScenarioStep, 'id' | 'body' | 'body_mode'>): MultipartRow[] {
  if (step.body_mode === 'multipart') {
    return (parseMultipartRows(JSON.stringify(step.body)) ?? []).map((row, at) => ({ ...row, id: stepFileRowId(step.id, at) }))
  }
  if (step.body_mode === 'binary') {
    return [{ ...parseBinaryBody(step.body ? JSON.stringify(step.body) : null), id: stepFileRowId(step.id, 'binary') }]
  }
  return []
}

/** After a save: the open Edit draft takes on the saved workflow. A save re-creates every step, so each
 * sent step takes its saved step's id as its key, and its keyed Form-data rows (or its Binary row) the ids
 * Run looks under, with their picked files. Files are copied, not moved: the Run view holds the old steps
 * until the list is read again. `sent` is the draft as it was saved; the saved steps come back in its order. */
export function adoptSavedSteps(draft: ScenarioSuiteDraft, sent: StepDraft[], saved: Array<Pick<ScenarioStep, 'id'>>): ScenarioSuiteDraft {
  const keys = new Map<string, string>()
  const rowIds = new Map<string, string>()
  sent.forEach((step, index) => {
    const target = saved[index]
    if (!target) return
    keys.set(step.key, target.id)
    if (step.bodyMode === 'multipart') {
      step.multipartRows.filter((row) => row.key.trim()).forEach((row, at) => rowIds.set(row.id, stepFileRowId(target.id, at)))
    } else if (step.bodyMode === 'binary') {
      const row = binaryRowOf(step.multipartRows)
      if (row) rowIds.set(row.id, stepFileRowId(target.id, 'binary'))
    }
  })
  // Every file is read before any is written, so one row's new id can't overwrite another's old one.
  const files = [...rowIds].map(([from, to]) => [to, getPickedFile(from)] as const)
  files.forEach(([to, file]) => setPickedFile(to, file ?? null))

  const keyOf = (key: string) => keys.get(key) ?? key
  const rekey = <T>(byKey: Record<string, T>): Record<string, T> =>
    Object.fromEntries(Object.entries(byKey).map(([key, value]) => [keyOf(key), value]))
  return {
    ...draft,
    form: {
      ...draft.form,
      steps: draft.form.steps.map((step) => ({
        ...step,
        key: keyOf(step.key),
        multipartRows: step.multipartRows.map((row) => ({ ...row, id: rowIds.get(row.id) ?? row.id })),
      })),
    },
    dryRunResults: rekey(draft.dryRunResults),
    fieldTouched: rekey(draft.fieldTouched),
    collapsedKeys: draft.collapsedKeys.map(keyOf),
    noExampleHint: rekey(draft.noExampleHint),
  }
}

/** Copies of `rows` with new ids, the picked files carried to them: a duplicated step keeps its files and
 * choosing another for the copy leaves the original's alone. */
export function cloneMultipartRows(rows: MultipartRow[]): MultipartRow[] {
  return rows.map((row) => {
    const id = crypto.randomUUID()
    const file = getPickedFile(row.id)
    if (file) setPickedFile(id, file)
    return { ...row, id }
  })
}

/** `savedStepMissingFile` for a step as the Edit view holds it, which its own Send uses. */
export function draftStepMissingFile(step: Pick<StepDraft, 'method' | 'bodyMode' | 'multipartRows'>): string | null {
  if (!BODY_METHODS.has(step.method)) return null
  if (step.bodyMode === 'multipart') {
    const keys = filesToChooseAgain(step.multipartRows)
    return keys.length > 0 ? chooseFileMessage(keys) : null
  }
  if (step.bodyMode !== 'binary') return null
  const row = binaryRowOf(step.multipartRows)
  return row && getPickedFile(row.id) ? null : CHOOSE_BINARY_FILE_MESSAGE
}

/** The first of the steps about to run that is short of a file, named by its place in the whole
 * workflow (`all`), or `null` when a run may start. */
export function firstStepMissingFile(all: ScenarioStep[], running: ScenarioStep[]): string | null {
  for (const step of running) {
    const message = savedStepMissingFile(step)
    if (message) return `step ${all.findIndex((s) => s.id === step.id) + 1} (${step.label}): ${message}`
  }
  return null
}

/** Why a saved step can't be sent for want of a picked file (a File row, or the Binary body), or `null`. */
export function savedStepMissingFile(step: Pick<ScenarioStep, 'id' | 'method' | 'body' | 'body_mode'>): string | null {
  if (!BODY_METHODS.has(step.method)) return null
  const rows = savedStepFileRows(step)
  if (step.body_mode === 'multipart') {
    const keys = filesToChooseAgain(rows)
    return keys.length > 0 ? chooseFileMessage(keys) : null
  }
  if (step.body_mode === 'binary') return rows[0] && getPickedFile(rows[0].id) ? null : CHOOSE_BINARY_FILE_MESSAGE
  return null
}
