/** The address with each empty query parameter (`key=`, exact key) that has a contract sample sent as
 *  `key=<sample>`. Only applied at Send: the URL bar, the Params rows and the saved endpoint keep the empty
 *  value. A filled value and a bare `key` (no `=`) are left alone; order, the fragment and `{{variables}}` are
 *  kept, and nothing is URL-encoded (as the Params rows write it). */
export function fillQuerySamples(url: string, samples: ReadonlyMap<string, string> | undefined): string {
  if (!samples || samples.size === 0) return url
  const hashAt = url.indexOf('#')
  const beforeHash = hashAt === -1 ? url : url.slice(0, hashAt)
  const hash = hashAt === -1 ? '' : url.slice(hashAt)
  const queryAt = beforeHash.indexOf('?')
  if (queryAt === -1) return url
  const parts = beforeHash.slice(queryAt + 1).split('&').map((part) => {
    const eq = part.indexOf('=')
    if (eq === -1 || eq !== part.length - 1) return part
    const sample = samples.get(part.slice(0, eq))
    return sample ? `${part}${sample}` : part
  })
  return `${beforeHash.slice(0, queryAt + 1)}${parts.join('&')}${hash}`
}
