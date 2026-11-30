import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { playEffect } from '@/lib/sakuga'
import { useUIStore } from '@/lib/store'

/** Plays one short effect where each new toast lands, while the Anime effects switch is on. */
export function ToastEffects() {
  const animeEffects = useUIStore((s) => s.animeLevel !== 'off')
  const { pathname } = useLocation()

  useEffect(() => {
    // The sign-in stage keeps its own motion, and off means no observer at all.
    if (!animeEffects || pathname === '/login' || pathname === '/register') return

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue
          // Sonner may add the list and its first toast together, so look inside added nodes too.
          const toasts = node.matches('[data-sonner-toast]')
            ? [node]
            : node.querySelectorAll('[data-sonner-toast]')
          for (const li of toasts) {
            if (li.getAttribute('data-type') !== 'loading') playEffect(li, 'toast')
          }
        }
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [animeEffects, pathname])

  return null
}
