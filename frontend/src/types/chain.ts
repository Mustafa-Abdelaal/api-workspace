export type ChainRuleScope = 'env' | 'project' | 'global'

export interface ChainRule {
  id: string
  jsonPath: string
  variableKey: string
  scope: ChainRuleScope
}

/** A chain rule as the API stores it on an endpoint (ADR 034) — no client-side `id`. */
export interface EndpointChainRule {
  json_path: string
  variable_key: string
  scope: ChainRuleScope
}
