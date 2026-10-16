import { useState } from 'react'

/**
 * True from the first render where `open` is true, and true for good after that.
 *
 * Gates a lazily loaded dialog: it is not mounted (so its chunk is not fetched) until the
 * user first opens it, and then stays mounted so later closes keep their exit animation
 * and focus return exactly as an always-mounted dialog would.
 */
export function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  return opened || open
}
