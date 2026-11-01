import type { Environment } from '@/types/variable'

const PRODUCTION_WORDS = new Set(['prod', 'production', 'live'])
/** A word before `prod` that makes it not production (`pre-prod`, `Non Production`). */
const NEGATING_WORDS = new Set(['pre', 'non'])

/**
 * True when an environment's name marks it as production-like — a whole word `prod`,
 * `production` or `live` in any case (`Production`, `prod-eu`, `EU Live`, `ProdUS`), so
 * the environment picker can flag it before a request goes out. Words are split on
 * anything that isn't a letter or digit, on lower→upper case changes (`ProdUS`), before
 * a capitalised word after capitals (`EUProd`, `APIProd`) and between letters and digits
 * (`prod1`, `Prod2-EU`, `live2`), so `product-catalog`, `liveness`, `preproduction` or
 * `pre-prod` aren't flagged.
 */
export function isProductionLikeEnvironment(name: string): boolean {
  const words = name
    .split(/[^a-zA-Z0-9]+|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])|(?<=[a-zA-Z])(?=\d)|(?<=\d)(?=[a-zA-Z])/)
    .map((word) => word.toLowerCase())
  return words.some((word, i) => PRODUCTION_WORDS.has(word) && !NEGATING_WORDS.has(words[i - 1] ?? ''))
}

/**
 * The first-run default for a member with no selection in the project: the first
 * shared, non-production environment in list order (the server sorts by name).
 * Never Production — never the viewer's private `local` environment, which is
 * opt-in only. `undefined` means there is nothing safe to default someone onto.
 */
export function firstStartingEnvironment(environments: Environment[]): Environment | undefined {
  return environments.find((e) => !e.is_local && !isProductionLikeEnvironment(e.name))
}
