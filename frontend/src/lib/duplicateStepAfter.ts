import { cloneMultipartRows } from '@/lib/stepFileRows'
import type { StepDraft } from '@/lib/stepDraft'

/** Returns a new step list with a deep copy of the step whose `key` matches inserted
 *  directly after it. The copy gets a fresh `key` (crypto.randomUUID()) and its three
 *  "detached by sync" fields cleared to `null` (the copy is unsaved). When no step has
 *  the given key, the input array is returned unchanged. */
export function duplicateStepAfter(steps: StepDraft[], key: string): StepDraft[] {
  const index = steps.findIndex((step) => step.key === key)
  if (index === -1) return steps
  const copy = JSON.parse(JSON.stringify(steps[index])) as StepDraft
  copy.key = crypto.randomUUID()
  // New row ids, so choosing another file on the copy leaves the original's alone.
  copy.multipartRows = cloneMultipartRows(copy.multipartRows)
  copy.detachedFrom = null
  copy.detachedDismissedBy = null
  copy.detachedDismissedAt = null
  const result = [...steps]
  result.splice(index + 1, 0, copy)
  return result
}
