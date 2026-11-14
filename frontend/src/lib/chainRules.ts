import type { ChainRule, EndpointChainRule } from '@/types/chain'
import type { ExtractRowDraft } from '@/lib/stepDraft'

/** An endpoint's saved rules as editable tab rows, each with a fresh row id. */
export function chainRulesFromEndpoint(saved: EndpointChainRule[] | null | undefined): ChainRule[] {
  return (saved ?? []).map((r) => ({ id: crypto.randomUUID(), jsonPath: r.json_path, variableKey: r.variable_key, scope: r.scope }))
}

/** Whether `rows` are exactly what an endpoint's saved rules look like as rows — i.e. the prefill
 *  from an earlier pick that nobody has touched since (row ids ignored). */
function areRowsForSavedRules(rows: ExtractRowDraft[], saved: EndpointChainRule[] | null | undefined): boolean {
  const expected = saved ?? []
  return (
    rows.length === expected.length &&
    rows.every(
      (row, index) =>
        row.jsonPath === expected[index].json_path &&
        row.variableKey === expected[index].variable_key &&
        row.scope === expected[index].scope,
    )
  )
}

/** A step's Extract rows after an endpoint is picked: the endpoint's saved rules when the step has
 *  none yet, or when its rows are still the previous endpoint's untouched prefill — so changing the
 *  endpoint replaces them. Rows the user typed or edited always win. `previousSaved` is the step's
 *  current endpoint's saved rules; `undefined` means that endpoint isn't known (keep the rows). */
export function extractRowsOnPick(
  existing: ExtractRowDraft[] | undefined,
  saved: EndpointChainRule[] | null | undefined,
  previousSaved?: EndpointChainRule[] | null,
): ExtractRowDraft[] {
  if (!existing || existing.length === 0) return chainRulesFromEndpoint(saved)
  if (previousSaved === undefined) return existing
  return areRowsForSavedRules(existing, previousSaved) ? chainRulesFromEndpoint(saved) : existing
}

/** An endpoint's saved rules with their keys in contract order. The API returns them in that
 *  order, but the dirty diff compares JSON strings, so it never relies on the server's order. */
export function normalizeChainRules(saved: EndpointChainRule[] | null | undefined): EndpointChainRule[] {
  return (saved ?? []).map((r) => ({ json_path: r.json_path, variable_key: r.variable_key, scope: r.scope }))
}

/** What Save submits for a tab's rules. A rule still missing its path or variable never
 *  runs at Send (useExecuteRequest skips it) and the API requires both, so it isn't saved. */
export function chainRulesToPayload(rules: ChainRule[]): EndpointChainRule[] {
  return rules
    .filter((r) => r.jsonPath.trim() && r.variableKey.trim())
    .map((r) => ({ json_path: r.jsonPath.trim(), variable_key: r.variableKey.trim(), scope: r.scope }))
}
