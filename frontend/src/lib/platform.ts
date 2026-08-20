// Modern browsers expose `navigator.userAgentData.platform`; `navigator.platform` is the
// deprecated fallback for browsers (Firefox, Safari) that don't implement it yet.
export function isMacPlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
  const platform = uaData?.platform || navigator.platform || navigator.userAgent
  return /mac/i.test(platform ?? '')
}
