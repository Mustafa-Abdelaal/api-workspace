export type ChainRuleScope = 'env' | 'project' | 'global'

export interface ChainRule {
  id: string
  jsonPath: string
  variableKey: string
  scope: ChainRuleScope
}
