import { toast } from 'sonner'

/**
 * Easter egg: type "fun mode" into the request URL bar.
 * Self-contained — no global flag, no store entry. Fully reverts itself after a few seconds.
 */

const HUE_SPIN_STYLE_ID = 'fun-mode-hue-spin-keyframes'
const HUE_SPIN_CLASS = 'fun-mode-hue-spin'
const DURATION_MS = 6000
const TICK_MS = 150

let funModeActive = false

function ensureHueSpinStyle(): void {
  if (document.getElementById(HUE_SPIN_STYLE_ID)) return
  const style = document.createElement('style')
  style.id = HUE_SPIN_STYLE_ID
  style.textContent = `
    @keyframes fun-mode-hue-spin {
      from { filter: hue-rotate(0deg) saturate(1.8); }
      to   { filter: hue-rotate(360deg) saturate(1.8); }
    }
    .${HUE_SPIN_CLASS} {
      animation: fun-mode-hue-spin 1.4s linear infinite;
    }
  `
  document.head.appendChild(style)
}

export function triggerFunMode(): void {
  if (funModeActive) return
  funModeActive = true

  toast.success('🌈 FUN MODE ENGAGED', {
    description: 'Somebody call an interior decorator.',
    duration: 3000,
  })

  ensureHueSpinStyle()
  document.documentElement.classList.add(HUE_SPIN_CLASS)

  const targets = Array.from(document.querySelectorAll<HTMLElement>('[class]'))
  const originalBg = new Map<HTMLElement, string>()
  const originalTransition = new Map<HTMLElement, string>()

  targets.forEach((el) => {
    originalBg.set(el, el.style.backgroundColor)
    originalTransition.set(el, el.style.transition)
    el.style.transition = 'background-color 150ms ease'
  })

  let tick = 0
  const intervalId = window.setInterval(() => {
    tick++
    targets.forEach((el, i) => {
      const hue = (tick * 27 + i * 11) % 360
      el.style.backgroundColor = `hsla(${hue}, 95%, 60%, 0.35)`
    })
  }, TICK_MS)

  window.setTimeout(() => {
    window.clearInterval(intervalId)
    document.documentElement.classList.remove(HUE_SPIN_CLASS)
    targets.forEach((el) => {
      el.style.backgroundColor = originalBg.get(el) ?? ''
      el.style.transition = originalTransition.get(el) ?? ''
    })
    funModeActive = false
    toast('Fun mode wore off. Back to business. 🥲')
  }, DURATION_MS)
}
