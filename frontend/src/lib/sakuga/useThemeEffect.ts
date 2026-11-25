import { useEffect, useRef, type RefObject } from 'react'
import { useUIStore } from '@/lib/store'
import { playEffect } from '@/lib/sakuga'

/**
 * Plays the theme effect at `anchorRef` whenever the stored theme changes after mount.
 * One mount per page, so the menu item, Search everywhere's "Toggle theme" command and the
 * keyboard shortcut all fire it without editing those call sites. The first render is skipped.
 */
export function useThemeEffect(anchorRef: RefObject<Element | null>) {
  const theme = useUIStore((s) => s.theme)
  const previousTheme = useRef(theme)

  useEffect(() => {
    if (previousTheme.current === theme) return
    previousTheme.current = theme
    void playEffect(anchorRef.current, 'theme')
  }, [theme, anchorRef])
}