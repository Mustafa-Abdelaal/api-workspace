import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { copyToClipboard } from '@/lib/clipboard'
import { ENRICH_NO_PICK, enrichCounts, notBroughtOver } from '@/lib/enrichPostman'
import type { EnrichCandidate, EnrichMatch, EnrichPair, LeftOutRequest, NotBroughtOver } from '@/lib/enrichPostman'
import type { ImportPlan, ImportPlanEndpoint } from '@/lib/importPostman'

interface EnrichSyncedPreviewProps {
  plan: ImportPlan
  matches: EnrichMatch[]
  /** The endpoint the user chose for each ambiguous request, by planned id; `ENRICH_NO_PICK` or missing leaves it out. */
  picks: Record<string, string>
  onPick: (planId: string, endpointId: string) => void
  /** Matched requests the user unticked, by planned id. */
  skipped: ReadonlySet<string>
  onToggle: (planId: string, enrich: boolean) => void
  /** The requests that will be enriched, each with its endpoint, for the "Not brought over" line and the shared-endpoint warning. */
  pairs: EnrichPair[]
}

function describeCounts(planned: ImportPlanEndpoint): string {
  const { examples, values, notes, rules } = enrichCounts(planned)
  const parts = [
    examples > 0 && `${examples} example${examples === 1 ? '' : 's'}`,
    values > 0 && `${values} value${values === 1 ? '' : 's'}`,
    notes > 0 && `${notes} description${notes === 1 ? '' : 's'}`,
    rules > 0 && `${rules} rule${rules === 1 ? '' : 's'}`,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : 'nothing to add'
}

function endpointLabel(endpoint: EnrichCandidate): string {
  return `${endpoint.method} ${endpoint.path}`
}

/** "Not brought over: test-script Extractions rules (Login), request auth (Cart), …" */
export function NotBroughtOverLine({ groups }: { groups: NotBroughtOver[] }) {
  if (groups.length === 0) return null
  return (
    <p className="text-[10px] text-muted-foreground leading-snug">
      Not brought over:{' '}
      {groups.map((g) => `${g.what} (${g.names.slice(0, 3).join(', ')}${g.names.length > 3 ? `, and ${g.names.length - 3} more` : ''})`).join('; ')}.
    </p>
  )
}

/** Every request left out, scrollable, with a button that copies the list as plain text. */
export function LeftOutList({ heading, items, showReason }: { heading: string; items: LeftOutRequest[]; showReason: boolean }) {
  const [copied, setCopied] = useState(false)
  if (items.length === 0) return null

  async function handleCopy(anchor: Element) {
    const text = [heading, ...items.map((i) => `- ${i.name} (${i.method} ${i.path})${showReason ? `: ${i.reason}` : ''}`)].join('\n')
    if (!(await copyToClipboard(text, anchor))) return
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <section className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-1.5" aria-label={heading}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{heading} ({items.length})</p>
        <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-xs" onClick={(e) => void handleCopy(e.currentTarget)}>
          {copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy list'}
        </Button>
      </div>
      <ul className="flex max-h-40 flex-col gap-0.5 overflow-y-auto" aria-label={`${heading} requests`}>
        {items.map((item, i) => (
          <li key={i} className="text-xs">
            <span className="text-foreground">{item.name}</span>{' '}
            <span className="font-mono text-[10px] text-muted-foreground">{item.method} {item.path}</span>
            {showReason && <span className="text-[10px] text-muted-foreground"> · {item.reason}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** The preview of "Enrich synced endpoints" (ADR 038 §6): which synced endpoint each Postman request goes to. */
export function EnrichSyncedPreview({ plan, matches, picks, onPick, skipped, onToggle, pairs }: EnrichSyncedPreviewProps) {
  const pairedPlanIds = pairs.map((pair) => pair.planId)
  /** How many requests pair to each endpoint: several share one remembered pairing, so a re-import can't tell their examples apart. */
  const sharedBy = new Map<string, number>()
  for (const pair of pairs) sharedBy.set(pair.endpointId, (sharedBy.get(pair.endpointId) ?? 0) + 1)
  const sharedWarning = (endpointId: string, planId: string) => {
    const count = sharedBy.get(endpointId) ?? 0
    return count > 1 && (planned.get(planId)?.examples.length ?? 0) > 0
      ? `${count} requests pair to this endpoint; re-importing adds their examples again.`
      : null
  }
  const planned = new Map(plan.endpoints.map((p) => [p._id, p]))
  const matched = matches.filter((m): m is Extract<EnrichMatch, { kind: 'matched' }> => m.kind === 'matched')
  const ambiguous = matches.filter((m): m is Extract<EnrichMatch, { kind: 'ambiguous' }> => m.kind === 'ambiguous')
  const unmatched: LeftOutRequest[] = matches.flatMap((m) => {
    const p = planned.get(m.planId)
    return m.kind === 'unmatched' && p ? [{ name: p.name, method: p.method, path: p.matchPath, reason: 'No match' as const, planId: m.planId }] : []
  })

  return (
    <div className="flex flex-col gap-3" aria-label="Enrich synced endpoints">
      <p className="text-xs text-foreground leading-snug">
        This project is synced, so the import enriches its synced endpoints instead of creating new ones: each request's
        examples, values and descriptions go to the endpoint it matches. The contract, names and folders are not touched,
        and a value in the collection replaces the same value on the endpoint.
      </p>

      <section className="rounded-md border border-border bg-muted/20 p-3 flex flex-col gap-1.5" aria-label="Matched requests">
        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Matched ({matched.length})</p>
        {matched.length === 0 && <p className="text-xs text-muted-foreground">No request matched a synced endpoint.</p>}
        <ul className="flex flex-col gap-1.5">
          {matched.map((m) => {
            const p = planned.get(m.planId)!
            const labelId = `enrich-match-${m.planId}`
            return (
              <li key={m.planId} className="flex items-start gap-2 text-xs">
                <Checkbox
                  aria-labelledby={labelId}
                  checked={!skipped.has(m.planId)}
                  onCheckedChange={(v) => onToggle(m.planId, v === true)}
                  className="mt-0.5"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <div className="flex min-w-0 items-baseline justify-between gap-3">
                    <Label
                      id={labelId}
                      className="block min-w-0 cursor-pointer truncate text-xs leading-snug font-normal"
                      onClick={() => onToggle(m.planId, skipped.has(m.planId))}
                    >
                      <span className="text-foreground">{p.name}</span>
                      <span className="text-muted-foreground"> to </span>
                      <span className="font-mono text-[11px] text-foreground">{endpointLabel(m.endpoint)}</span>
                    </Label>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {m.remembered && 'paired before · '}
                      {describeCounts(p)}
                      {p.description && m.endpoint.hasNotes && ' · replaces Team notes'}
                    </span>
                  </div>
                  {!skipped.has(m.planId) && sharedWarning(m.endpoint.id, m.planId) && (
                    <p className="text-[10px] text-amber-700 dark:text-amber-400">{sharedWarning(m.endpoint.id, m.planId)}</p>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
        <NotBroughtOverLine groups={notBroughtOver(plan, pairedPlanIds)} />
      </section>

      {ambiguous.length > 0 && (
        <section className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 flex flex-col gap-2" aria-label="Requests to pick a match for">
          <p className="text-[10px] uppercase tracking-wide text-amber-800 dark:text-amber-400">Pick a match ({ambiguous.length})</p>
          <p className="text-[10px] text-muted-foreground leading-snug">
            These requests fit more than one synced endpoint about equally. Choose one, or leave the request out.
          </p>
          {ambiguous.map((m) => {
            const p = planned.get(m.planId)!
            const labelId = `enrich-pick-${m.planId}`
            const chosen = picks[m.planId] ?? ENRICH_NO_PICK
            return (
              <div key={m.planId} className="flex flex-col gap-1">
                <Label id={labelId} className="text-xs">
                  {p.name} <span className="font-mono text-[10px] text-muted-foreground">{p.method} {p.matchPath}</span>
                </Label>
                <Select value={chosen} onValueChange={(v) => onPick(m.planId, v ?? ENRICH_NO_PICK)}>
                  <SelectTrigger className="h-8 w-full text-xs" aria-labelledby={labelId}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ENRICH_NO_PICK} className="text-xs text-muted-foreground">Leave this request out</SelectItem>
                    {m.candidates.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs font-mono">{c.name} · {endpointLabel(c)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {chosen !== ENRICH_NO_PICK && sharedWarning(chosen, m.planId) && (
                  <p className="text-[10px] text-amber-700 dark:text-amber-400">{sharedWarning(chosen, m.planId)}</p>
                )}
              </div>
            )
          })}
        </section>
      )}

      {unmatched.length > 0 && (
        <div className="flex flex-col gap-1">
          <LeftOutList heading="No match, left out" items={unmatched} showReason={false} />
          <p className="text-[10px] text-muted-foreground leading-snug">
            No synced endpoint has this method and path, so these are skipped and not created. To add them as hand-made
            endpoints, untick Enrich and select just these requests.
          </p>
        </div>
      )}
    </div>
  )
}
