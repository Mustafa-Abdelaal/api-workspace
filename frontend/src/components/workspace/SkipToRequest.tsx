import { useEffect } from 'react'
import type { MouseEvent as ReactMouseEvent } from 'react'

const AREAS = ['sidebar', 'request', 'response'] as const
type Area = (typeof AREAS)[number]

function areaElements(name: Area): Element[] {
  if (name === 'sidebar') return Array.from(document.querySelectorAll('[data-focus-area="sidebar"]'))
  if (name === 'response') return Array.from(document.querySelectorAll('[data-focus-area="response"]'))
  return Array.from(document.querySelectorAll('input[aria-label="Request URL"]'))
}

function areaElement(name: Area): Element | null {
  for (const el of areaElements(name)) {
    if (!el.closest('[hidden]')) return el
  }
  return null
}

function currentArea(): Area {
  const active = document.activeElement
  if (active?.closest?.('[data-focus-area="sidebar"]')) return 'sidebar'
  if (active?.closest?.('[data-focus-area="response"]')) return 'response'
  return 'request'
}

const TABBABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'

function focusArea(name: Area): boolean {
  if (name === 'sidebar') {
    const area = areaElement('sidebar')
    if (!area) return false
    const target = (area.querySelector(TABBABLE) ?? area) as HTMLElement
    target.focus()
    return document.activeElement === target
  }
  if (name === 'request') {
    const input = areaElement('request') as HTMLElement | null
    if (!input) return false
    input.focus()
    return document.activeElement === input
  }
  const area = areaElement('response') as HTMLElement | null
  if (!area) return false
  area.focus()
  return document.activeElement === area
}

export function SkipToRequest() {
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.getModifierState('AltGraph') || e.code !== 'KeyJ') return
      const target = e.target as Element | null
      if (target?.closest?.('[role="dialog"]')) return
      const current = currentArea()
      const idx = AREAS.indexOf(current)
      let moved = false
      for (let i = 1; i <= AREAS.length; i++) {
        const candidate = AREAS[(idx + i) % AREAS.length]
        if (focusArea(candidate)) { moved = true; break }
      }
      if (moved) e.preventDefault()
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [])

  function handleClick(e: ReactMouseEvent<HTMLAnchorElement>) {
    e.preventDefault()
    const input = areaElement('request') as HTMLElement | null
    if (input) {
      input.focus()
    } else {
      const main = document.querySelector('[data-focus-area="main"]') as HTMLElement | null
      main?.focus()
    }
  }

  return (
    <a
      href="#request"
      onClick={handleClick}
      className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[60] focus:rounded-sm focus:bg-background focus:px-2 focus:py-1 focus:text-xs focus:font-medium focus:text-foreground focus:ring-1 focus:ring-primary"
    >
      Skip to request
    </a>
  )
}
