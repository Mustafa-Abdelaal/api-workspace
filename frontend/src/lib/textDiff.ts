/** A segment of a word-level diff: shared text, or text only one side holds. */
export type DiffSegment = { kind: 'same' | 'removed' | 'added'; text: string }

/** Above this token-count product the LCS matrix is too big; fall back to one
 *  removed and one added block so a huge body can never freeze the tab. */
const DIFF_TOKEN_CAP = 2_000_000

/** Splits `text` into tokens whose joined texts reproduce it exactly: a newline,
 *  a run of other whitespace, a word, or a single punctuation/other character. */
const TOKEN_RE = /\r?\n|[^\S\n]+|\w+|[^\s\w]/g

function tokenize(text: string): string[] {
  return text.match(TOKEN_RE) ?? []
}

function commonPrefix(a: string[], b: string[]): number {
  let n = 0
  while (n < a.length && n < b.length && a[n] === b[n]) n++
  return n
}

function commonSuffix(a: string[], b: string[], prefix: number): number {
  let n = 0
  while (prefix + n < a.length && prefix + n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++
  return n
}

/** Longest-common-subsequence lengths: `dp[i][j]` for the first `i` tokens of `a`
 *  and the first `j` tokens of `b`. */
function lcsLengths<T>(a: T[], b: T[]): number[][] {
  const dp: number[][] = []
  for (let i = 0; i <= a.length; i++) dp[i] = new Array<number>(b.length + 1).fill(0)
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1])
    }
  }
  return dp
}

/** A word-level diff of `before` against `after`: shared, removed and added
 *  segments whose texts, in order, rebuild both inputs. Common start and end
 *  are trimmed first, then an LCS drives the middle. Tokens are newline,
 *  whitespace run, word or one punctuation character. */
export function diffText(before: string, after: string): DiffSegment[] {
  const aTokens = tokenize(before)
  const bTokens = tokenize(after)
  const segments: DiffSegment[] = []
  const push = (kind: DiffSegment['kind'], text: string) => {
    if (!text) return
    const last = segments[segments.length - 1]
    if (last && last.kind === kind) last.text += text
    else segments.push({ kind, text })
  }

  const prefix = commonPrefix(aTokens, bTokens)
  const suffix = commonSuffix(aTokens, bTokens, prefix)

  if (aTokens.length * bTokens.length > DIFF_TOKEN_CAP) {
    push('same', aTokens.slice(0, prefix).join(''))
    push('removed', aTokens.slice(prefix, aTokens.length - suffix).join(''))
    push('added', bTokens.slice(prefix, bTokens.length - suffix).join(''))
    push('same', aTokens.slice(aTokens.length - suffix).join(''))
    return segments
  }

  const aMiddle = aTokens.slice(prefix, aTokens.length - suffix)
  const bMiddle = bTokens.slice(prefix, bTokens.length - suffix)
  const dp = lcsLengths(aMiddle, bMiddle)

  const middle: DiffSegment[] = []
  let i = aMiddle.length
  let j = bMiddle.length
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && aMiddle[i - 1] === bMiddle[j - 1]) {
      middle.push({ kind: 'same', text: aMiddle[i - 1] })
      i--
      j--
    } else if (j > 0 && dp[i][j] === dp[i][j - 1]) {
      middle.push({ kind: 'added', text: bMiddle[j - 1] })
      j--
    } else {
      middle.push({ kind: 'removed', text: aMiddle[i - 1] })
      i--
    }
  }
  middle.reverse()

  push('same', aTokens.slice(0, prefix).join(''))
  for (const segment of middle) push(segment.kind, segment.text)
  push('same', aTokens.slice(aTokens.length - suffix).join(''))
  return segments
}
