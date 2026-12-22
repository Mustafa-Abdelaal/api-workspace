import type { FolderCheckOutcome, FolderCheckResult } from '@/lib/folderCheck'
import type { FolderCheckRun } from '@/stores/folderCheckStore'

/** Problems are listed in this order, above the folded groups. */
const PROBLEM_ORDER = ['failed', 'drift', 'skipped'] as const

/** The problem rows in the order the tab and the copied report show them. */
export function folderCheckProblems(results: FolderCheckResult[]): FolderCheckResult[] {
  return PROBLEM_ORDER.flatMap((kind) => results.filter((r) => r.outcome.kind === kind))
}

/** The detail shown beside a result row and in the copied report. */
export function folderCheckDetail(outcome: FolderCheckOutcome): string {
  if (outcome.kind === 'failed') return outcome.status === 0 ? 'no response' : String(outcome.status)
  if (outcome.kind === 'drift') return outcome.detail
  if (outcome.kind === 'skipped') return `skipped: ${outcome.reason}`
  return ''
}

/** The counts line shown under the tab's header and in the copied report. */
export function folderCheckSummary(results: FolderCheckResult[]): string {
  const of = (kind: FolderCheckOutcome['kind']) => results.filter((r) => r.outcome.kind === kind)
  const failedCount = of('failed').length
  const driftCount = of('drift').length
  const skippedCount = of('skipped').length
  return [
    `${of('passed').length} passed`,
    `${failedCount} failed`,
    `${driftCount} ${driftCount === 1 ? "doesn't" : "don't"} match contract`,
    ...(skippedCount > 0 ? [`${skippedCount} skipped`] : []),
  ].join(' · ')
}

export interface FolderCheckReportInput {
  name: string
  run: FolderCheckRun
}

/** A folder check as Markdown for a ticket or chat: facts, problems first, then the folded counts. */
export function buildFolderCheckReport({ name, run }: FolderCheckReportInput): string {
  const results = run.results
  const problems = folderCheckProblems(results)
  const passed = results.filter((r) => r.outcome.kind === 'passed').length
  const unchecked = results.filter((r) => r.outcome.kind === 'unchecked').length
  const rest = [
    ...(passed > 0 ? [`${passed} passed`] : []),
    ...(unchecked > 0 ? [`${unchecked} not checked`] : []),
  ].join(' · ')

  const lines = [
    `## Check of ${name}`,
    '',
    `- **Environment:** ${run.environmentName ?? 'none'}`,
    `- **Checked at:** ${run.startedAt ?? ''}`,
    `- **Results:** ${folderCheckSummary(results)}`,
    ...(run.status === 'stopped' ? [`- **Stopped:** ${results.length} of ${run.total} checked`] : []),
  ]
  if (problems.length > 0) {
    lines.push(
      '',
      ...problems.map((result) => {
        const path = result.path.split(/[?#]/)[0].replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/]*@/i, '$1')
        return `- \`${result.method} ${path}\`: ${folderCheckDetail(result.outcome)}`
      }),
    )
  }
  if (rest) lines.push('', rest)
  return `${lines.join('\n')}\n`
}
