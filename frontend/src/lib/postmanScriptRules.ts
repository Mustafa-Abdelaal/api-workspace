import type { ChainRuleScope, EndpointChainRule } from '@/types/chain'

/**
 * The one Postman test-script habit the import keeps (UX-import-token-script): saving a value from
 * the JSON response into a variable, e.g. `pm.environment.set('accessToken', pm.response.json().token)`.
 * Each such call becomes an Extractions rule (ADR 034) on the request. Nothing is run or evaluated;
 * only this narrow, literal shape is recognised:
 *
 * - the setter is `pm.(environment|collectionVariables|variables|globals).set` or the legacy
 *   `postman.setEnvironmentVariable` / `postman.setGlobalVariable`;
 * - its first argument is a quoted name, its second the response JSON followed by `.key`, `['key']`
 *   or `[0]` accessors;
 * - the response JSON is `pm.response.json()`, `JSON.parse(responseBody)`, or a `var`/`let`/`const`
 *   whose whole right-hand side is one of those and which is never assigned again.
 *
 * Commented-out code is ignored, and any other code in the script is reported as not imported.
 */
export interface PostmanScriptRules {
  rules: EndpointChainRule[]
  /** Whether the script holds code besides the recognised calls (and the `pm.response.json()` alias
   *  they read), which the import leaves out. */
  hasOtherCode: boolean
}

/** The backend's limits on saved rules (ADR 034 §2). */
const MAX_RULES = 50
const MAX_JSON_PATH = 1024
const MAX_VARIABLE_KEY = 255

/** Where each setter writes. Postboy imports collection variables into the environments, and has no
 *  run-local scope, so `collectionVariables` and `variables` write the active environment too. */
const SETTER_SCOPES: Record<string, ChainRuleScope> = {
  environment: 'env',
  collectionVariables: 'env',
  variables: 'env',
  globals: 'global',
  setEnvironmentVariable: 'env',
  setGlobalVariable: 'global',
}

/** `pm.response.json()` or the legacy `JSON.parse(responseBody)`. */
const RESPONSE_JSON = String.raw`(?:pm\.response\.json\(\s*\)|JSON\.parse\(\s*responseBody\s*\))`

/** `var jsonData = pm.response.json();` — an alias a later call reads from. The response JSON must be
 *  the whole right-hand side: a `;`, or a line end the next line doesn't continue (`.data`, `[0]`…). */
const ALIAS_DECLARATION = new RegExp(
  String.raw`\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*${RESPONSE_JSON}(?=[ \t]*;|[ \t]*(?:\r?\n|$)(?!\s*[.[(\x60+\-*/%&|^?:,=<>!]))[ \t]*;?`,
  'g',
)

/** `.token`, `["access_token"]`, `['token']` or `[0]`. */
const ACCESSOR = String.raw`(?:\s*\.\s*[A-Za-z_$][\w$]*|\s*\[\s*(?:\d+|'[^'\n]*'|"[^"\n]*")\s*\])`

const SETTER = String.raw`(?:pm\.(environment|collectionVariables|globals|variables)\.set|postman\.(setEnvironmentVariable|setGlobalVariable))`

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * The script with every `//` and `/* *\/` comment replaced by spaces (newlines kept), in one
 * left-to-right pass. String and template literals are left intact, so a `//` inside a URL stays.
 */
function blankComments(code: string): string {
  let out = ''
  let i = 0
  while (i < code.length) {
    const ch = code[i]
    const next = code[i + 1]
    if (ch === '/' && next === '/') {
      const end = code.indexOf('\n', i)
      const stop = end === -1 ? code.length : end
      out += ' '.repeat(stop - i)
      i = stop
    } else if (ch === '/' && next === '*') {
      const end = code.indexOf('*/', i + 2)
      const stop = end === -1 ? code.length : end + 2
      out += code.slice(i, stop).replace(/[^\n]/g, ' ')
      i = stop
    } else if (ch === '"' || ch === "'" || ch === '`') {
      let j = i + 1
      while (j < code.length && code[j] !== ch && !(ch !== '`' && code[j] === '\n')) {
        j += code[j] === '\\' ? 2 : 1
      }
      const stop = Math.min(j + 1, code.length)
      out += code.slice(i, stop)
      i = stop
    } else {
      out += ch
      i++
    }
  }
  return out
}

/** `.data["access_token"][0]` → `data.access_token.0`, or `null` when a key is blank or holds a `.`,
 *  which the Extractions path can't address. */
function accessorsToPath(accessors: string): string | null {
  const segments: string[] = []
  for (const match of accessors.matchAll(/\.\s*([A-Za-z_$][\w$]*)|\[\s*(\d+|'[^'\n]*'|"[^"\n]*")\s*\]/g)) {
    const segment = match[1] ?? match[2].replace(/^['"]|['"]$/g, '')
    if (segment.trim() === '' || segment.includes('.')) return null
    segments.push(segment)
  }
  return segments.length > 0 ? segments.join('.') : null
}

/** Whether an alias is assigned anything but the response JSON, e.g. `j = j.data`. Declaring it
 *  again with the response JSON (Postman's own snippets repeat `var jsonData = pm.response.json()`
 *  inside each `pm.test`) doesn't count. */
function isReassigned(code: string, alias: string): boolean {
  const assignments = code.replace(ALIAS_DECLARATION, '').match(new RegExp(String.raw`(?<![\w$.])${escapeRegExp(alias)}\s*(?:[-+*/%&|^]|\*\*|<<|>>>?|&&|\|\||\?\?)?=(?!=)|(?:\+\+|--)\s*${escapeRegExp(alias)}(?![\w$])|(?<![\w$.])${escapeRegExp(alias)}\s*(?:\+\+|--)`, 'g'))
  return (assignments?.length ?? 0) > 0
}

/** The Extractions rules a request's test script stands for, and whether it holds anything else. */
export function rulesFromPostmanScript(code: string): PostmanScriptRules {
  const text = blankComments(code)
  const aliases = [...new Set([...text.matchAll(ALIAS_DECLARATION)].map((m) => m[1]))].filter((alias) => !isReassigned(text, alias))
  const source = [RESPONSE_JSON, ...aliases.map((alias) => `(?<![\\w$.])${escapeRegExp(alias)}`)].join('|')
  const setCall = new RegExp(
    String.raw`${SETTER}\s*\(\s*(['"])([^'"\n]+)\3\s*,\s*(?:${source})((?:${ACCESSOR})+)\s*\)\s*;?`,
    'g',
  )

  const rules: EndpointChainRule[] = []
  const rest = text.replace(setCall, (whole, pmScope: string | undefined, legacySetter: string | undefined, _quote: string, key: string, accessors: string) => {
    const jsonPath = accessorsToPath(accessors)
    const variableKey = key.trim()
    const scope = SETTER_SCOPES[pmScope ?? legacySetter ?? '']
    if (!jsonPath || !variableKey || !scope || jsonPath.length > MAX_JSON_PATH || variableKey.length > MAX_VARIABLE_KEY) {
      return whole
    }
    if (rules.some((r) => r.json_path === jsonPath && r.variable_key === variableKey && r.scope === scope)) return ''
    if (rules.length >= MAX_RULES) return whole
    rules.push({ json_path: jsonPath, variable_key: variableKey, scope })
    return ''
  })

  // The alias declarations go only when a rule read from the response; otherwise they stay as
  // other code, so a script that only parses the body still reads as not imported.
  const remaining = rules.length > 0 ? rest.replace(ALIAS_DECLARATION, '') : rest
  return { rules, hasOtherCode: remaining.replace(/[;\s]/g, '') !== '' }
}
