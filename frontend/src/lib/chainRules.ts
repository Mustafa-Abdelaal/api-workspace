import type { ChainRule, EndpointChainRule } from '@/types/chain'

/** An endpoint's saved rules as editable tab rows, each with a fresh row id. */
export function chainRulesFromEndpoint(saved: EndpointChainRule[] | null | undefined): ChainRule[] {
  return (saved ?? []).map((r) => ({ id: crypto.randomUUID(), jsonPath: r.json_path, variableKey: r.variable_key, scope: r.scope }))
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
