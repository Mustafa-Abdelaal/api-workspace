import { toast } from 'sonner'

/**
 * Easter eggs: type one of the magic phrases into the request URL bar, then click Send to
 * toggle it on; click Send again (phrase still in the bar) to toggle it off. Fully
 * self-contained — no store entry, no app-wide flag, no other module needs to know this exists.
 *
 * CSS safety rule: popover/dialog/menu content elements (`[data-slot$="-content"]`) already
 * manage their own `position` (fixed/floating) and rely on their own `animation`/`transition`
 * completing to know when to unmount on close. Never set `position`, `animation`, or
 * `transition` directly on those real nodes — decorate them only via ::before/::after pseudo
 * layers, which don't interfere with that. Doing otherwise previously broke dialog centering
 * and made dialogs impossible to close.
 */

const STYLE_ID = 'fun-mode-styles'
const HTML_CLASS = 'fun-mode'

const FUN_MODE_CSS = `
@keyframes fun-mode-flow {
  to { transform: translateX(-50%); }
}
@keyframes fun-mode-modal-burst {
  0%   { opacity: 0;   transform: scale(.82); }
  55%  { opacity: .6;  transform: scale(1.06); }
  100% { opacity: .5;  transform: scale(1); }
}
@keyframes fun-mode-loading {
  50% { opacity: .2; }
}

.${HTML_CLASS} {
  --fun-gradient: linear-gradient(115deg, #ff2ec4, #7c4dff, #00e5ff, #39ff88, #ffe600, #ff8a00, #ff2ec4);
  scrollbar-color: #7c4dff transparent;
  scrollbar-width: thin;
}

/* Ambient background lighting — fixed, behind everything, never intercepts clicks */
.${HTML_CLASS} body::before {
  content: '';
  position: fixed;
  inset: -10%;
  z-index: 0;
  pointer-events: none;
  background:
    radial-gradient(38rem 28rem at 8% 10%, rgba(255,46,196,.14), transparent 60%),
    radial-gradient(34rem 26rem at 92% 15%, rgba(0,229,255,.12), transparent 60%),
    radial-gradient(40rem 30rem at 20% 95%, rgba(124,77,255,.12), transparent 60%),
    radial-gradient(36rem 28rem at 85% 90%, rgba(57,255,136,.1), transparent 60%);
}

/* The one thing that keeps moving: a rainbow strip along the top, slid by transform. Everything
   else in this theme holds still, because a moving gradient or glow on every control is redrawn
   on every frame (DESIGN.md "Motion budget"). */
.${HTML_CLASS} body::after {
  content: '';
  position: fixed;
  top: 0;
  left: 0;
  z-index: 2147482000;
  width: 200%;
  height: 4px;
  pointer-events: none;
  background: var(--fun-gradient);
  background-size: 50% 100%;
  animation: fun-mode-flow 6s linear infinite;
}

/*
 * Neon gradient border ring.
 * Group A (buttons/fields/generic panels) are normally position:static, so we give them
 * position:relative ourselves to anchor the pseudo ring.
 * Group B (popover/dialog/menu content — [data-slot$="-content"]) is EXCLUDED from this
 * block on purpose: those elements are already position:fixed/absolute via their own
 * component logic, and forcing position:relative on them breaks that positioning entirely.
 */
.${HTML_CLASS} [data-slot="button"],
.${HTML_CLASS} [data-slot="input"],
.${HTML_CLASS} [data-slot="textarea"],
.${HTML_CLASS} [data-slot="select-trigger"],
.${HTML_CLASS} .border:not([data-slot$="-content"]) {
  position: relative;
  transition: transform .15s ease;
}

/*
 * Ring pseudo-elements: pseudo-only, so they're safe to add to Group B too — they never
 * touch the real node's own position/animation/transition.
 */
.${HTML_CLASS} [data-slot="button"]::before,
.${HTML_CLASS} [data-slot="input"]::before,
.${HTML_CLASS} [data-slot="textarea"]::before,
.${HTML_CLASS} [data-slot="select-trigger"]::before,
.${HTML_CLASS} [data-slot="dialog-content"]::before,
.${HTML_CLASS} [data-slot="popover-content"]::before,
.${HTML_CLASS} [data-slot="dropdown-menu-content"]::before,
.${HTML_CLASS} [data-slot="context-menu-content"]::before,
.${HTML_CLASS} [data-slot="select-content"]::before,
.${HTML_CLASS} .border:not([data-slot$="-content"])::before {
  content: '';
  position: absolute;
  inset: -1px;
  z-index: 1;
  border-radius: inherit;
  padding: 1.5px;
  background: var(--fun-gradient);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
          mask-composite: exclude;
  opacity: .85;
  pointer-events: none;
}

/*
 * Soft ambient glow behind panels/cards/sidebars — generic bordered+rounded containers only.
 * Excludes [data-slot$="-content"] like the blocks above: popups keep their own shadow.
 */
.${HTML_CLASS} .border.rounded-md:not([data-slot$="-content"]),
.${HTML_CLASS} .border.rounded-lg:not([data-slot$="-content"]),
.${HTML_CLASS} .border.rounded-xl:not([data-slot$="-content"]),
.${HTML_CLASS} .border.rounded-2xl:not([data-slot$="-content"]) {
  box-shadow: 0 0 14px 1px rgba(124,77,255,.35);
}

/* Buttons — glowing hover bloom */
.${HTML_CLASS} [data-slot="button"]:hover {
  box-shadow: 0 0 0 1px rgba(255,255,255,.06), 0 0 18px 2px rgba(0,229,255,.45), 0 0 34px 10px rgba(124,77,255,.3);
  filter: brightness(1.08);
  transform: translateY(-1px);
}
.${HTML_CLASS} [data-slot="button"]:active {
  box-shadow: 0 0 0 1px rgba(255,255,255,.08), 0 0 10px 1px rgba(255,46,196,.55);
  transform: translateY(0);
}

/* Inputs — a neon focus glow instead of a static border */
.${HTML_CLASS} [data-slot="input"]:focus-visible,
.${HTML_CLASS} [data-slot="textarea"]:focus-visible,
.${HTML_CLASS} [data-slot="select-trigger"]:focus-visible {
  outline: none;
  box-shadow: 0 0 0 2px #00e5ff, 0 0 16px 3px rgba(255,46,196,.55);
}
.${HTML_CLASS} input,
.${HTML_CLASS} textarea,
.${HTML_CLASS} [contenteditable] {
  caret-color: #ff2ec4;
}

/* Generic focus-visible neon outline for everything else — excludes popup content roots for the same reason as above */
.${HTML_CLASS} *:focus-visible:not([data-slot$="-content"]) {
  outline: 2px solid #00e5ff;
  outline-offset: 2px;
}

/* Dialogs/popovers/menus — dramatic glow burst behind the entrance, purely a pseudo layer, never touches the real node */
.${HTML_CLASS} [data-slot="dialog-content"][data-open]::after,
.${HTML_CLASS} [data-slot="popover-content"][data-open]::after,
.${HTML_CLASS} [data-slot="dropdown-menu-content"][data-open]::after,
.${HTML_CLASS} [data-slot="select-content"][data-open]::after,
.${HTML_CLASS} [data-slot="context-menu-content"][data-open]::after {
  content: '';
  position: absolute;
  inset: -18px;
  z-index: -1;
  border-radius: inherit;
  background: radial-gradient(closest-side, rgba(124,77,255,.9), rgba(0,229,255,.55) 70%, transparent);
  animation: fun-mode-modal-burst .5s cubic-bezier(.2,1.4,.4,1) both;
  pointer-events: none;
}

/* Toasts — neon-edged. Sonner drives its own enter/exit via inline transform/opacity, not class animations, so decorating is safe. */
.${HTML_CLASS} [data-sonner-toast] {
  overflow: visible;
}
.${HTML_CLASS} [data-sonner-toast]::before {
  content: '';
  position: absolute;
  inset: -1.5px;
  z-index: 1;
  border-radius: inherit;
  padding: 1.5px;
  background: var(--fun-gradient);
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
          mask-composite: exclude;
  pointer-events: none;
}
.${HTML_CLASS} [data-sonner-toast]::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  box-shadow: 0 0 18px 4px rgba(124,77,255,.5);
  pointer-events: none;
}

/* Loaders — a rainbow pulse instead of a plain one */
.${HTML_CLASS} [role="status"][aria-label="Loading"] {
  background: linear-gradient(90deg, #ff2ec4, #7c4dff, #00e5ff, #39ff88, #ffe600, #ff8a00, #ff2ec4);
  animation: fun-mode-loading 1.4s ease-in-out infinite;
  opacity: .5;
}

/* Scrollbars */
.${HTML_CLASS} ::-webkit-scrollbar { width: 12px; height: 12px; }
.${HTML_CLASS} ::-webkit-scrollbar-track { background: transparent; }
.${HTML_CLASS} ::-webkit-scrollbar-thumb {
  background: linear-gradient(180deg, #ff2ec4, #7c4dff, #00e5ff, #39ff88, #ffe600, #ff8a00);
  background-clip: padding-box;
  border: 2px solid transparent;
  border-radius: 999px;
}

/* Selection */
.${HTML_CLASS} ::selection {
  background-color: #ff2ec4;
  color: #fff;
}

@media (prefers-reduced-motion: reduce) {
  .${HTML_CLASS} *, .${HTML_CLASS} *::before, .${HTML_CLASS} *::after {
    animation: none !important;
  }
}
`

const CRAZY_OVERLAY_ID = 'crazy-mode-overlay'
const CRAZY_CSS = `
@keyframes fun-mode-crazy {
  to { transform: translateX(-50%); }
}
#${CRAZY_OVERLAY_ID} {
  position: fixed;
  inset: 0;
  z-index: 2147482000;
  overflow: hidden;
  pointer-events: none;
}
#${CRAZY_OVERLAY_ID}::before {
  content: '';
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 200%;
  opacity: .35;
  background: linear-gradient(90deg, #ff2ec4, #7c4dff, #00e5ff, #39ff88, #ffe600, #ff8a00, #ff2ec4);
  background-size: 50% 100%;
  animation: fun-mode-crazy .9s linear infinite;
}
#${CRAZY_OVERLAY_ID}::after {
  content: '';
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 200%;
  opacity: .25;
  background: linear-gradient(180deg, transparent, #ff2ec4, transparent, #00e5ff, transparent);
  background-size: 100% 50%;
  animation: fun-mode-crazy-rise 1.6s linear infinite;
}
@keyframes fun-mode-crazy-rise {
  to { transform: translateY(-50%); }
}
@media (prefers-reduced-motion: reduce) {
  #${CRAZY_OVERLAY_ID}::before, #${CRAZY_OVERLAY_ID}::after { animation: none; }
}
`

function ensureFunModeStylesheet(): void {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = FUN_MODE_CSS + CRAZY_CSS
  document.head.appendChild(style)
}

/** Toggles the "RGB Gamer Edition" theme on/off. */
export function triggerFunMode(): void {
  ensureFunModeStylesheet()
  const html = document.documentElement
  const nextActive = !html.classList.contains(HTML_CLASS)
  html.classList.toggle(HTML_CLASS, nextActive)

  if (nextActive) {
    toast.success('🎮 RGB GAMER MODE ENGAGED', {
      description: 'Your API client now has 16.8 million colors of dedication.',
      duration: 3500,
    })
  } else {
    toast('RGB gamer mode disengaged. Beige mode restored.', { duration: 2500 })
  }
}

/**
 * The original "fun mode" prototype: a few seconds of rainbow over the whole window. One
 * click-through overlay whose two strips of colour slide sideways and upwards by transform, slowly
 * enough to stay under three flashes a second (it used to recolour every element on the
 * page several times a second, which froze the app). Triggering it again removes it at once.
 */
let crazyModeTimeoutId: number | null = null

function stopCrazyMode(message: string): void {
  if (crazyModeTimeoutId !== null) window.clearTimeout(crazyModeTimeoutId)
  crazyModeTimeoutId = null
  document.getElementById(CRAZY_OVERLAY_ID)?.remove()
  toast(message)
}

export function triggerCrazyMode(): void {
  if (crazyModeTimeoutId !== null) {
    stopCrazyMode('Crazy mode wore off. Back to business. 🥲')
    return
  }

  toast.success('🌈 CRAZY MODE ENGAGED', {
    description: 'Somebody call an interior decorator.',
    duration: 3000,
  })

  ensureFunModeStylesheet()
  const overlay = document.createElement('div')
  overlay.id = CRAZY_OVERLAY_ID
  overlay.setAttribute('aria-hidden', 'true')
  document.body.appendChild(overlay)

  crazyModeTimeoutId = window.setTimeout(() => {
    stopCrazyMode('Crazy mode wore off. Back to business. 🥲')
  }, 6000)
}

/**
 * Inside joke: relabels every button on the page "insurance". Snapshots whichever buttons
 * exist at the moment it's triggered — not reactive to buttons that mount afterward, which
 * is fine for an easter egg.
 */
let ramadanModeActive = false
let ramadanOriginalTexts: Array<{ node: Text; original: string }> = []

function collectButtonTextNodes(): Text[] {
  const buttons = document.querySelectorAll<HTMLElement>('[data-slot="button"], button')
  const textNodes: Text[] = []
  buttons.forEach((btn) => {
    const walker = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT)
    let node = walker.nextNode()
    while (node) {
      if (node.textContent && node.textContent.trim()) {
        textNodes.push(node as Text)
      }
      node = walker.nextNode()
    }
  })
  return textNodes
}

export function triggerRamadanMode(): void {
  if (ramadanModeActive) {
    ramadanOriginalTexts.forEach(({ node, original }) => {
      node.textContent = original
    })
    ramadanOriginalTexts = []
    ramadanModeActive = false
    toast('Ramadan mode disengaged. The buttons remember what they used to be.')
    return
  }

  const nodes = collectButtonTextNodes()
  ramadanOriginalTexts = nodes.map((node) => ({ node, original: node.textContent ?? '' }))
  nodes.forEach((node) => {
    node.textContent = 'insurance'
  })
  ramadanModeActive = true

  toast.success('📋 RAMADAN MODE ENGAGED', {
    description: 'Every button is insurance now. You know who you are.',
    duration: 3000,
  })
}

const EASTER_EGGS: Record<string, () => void> = {
  'fun mode': triggerFunMode,
  'crazy mode': triggerCrazyMode,
  ramadan: triggerRamadanMode,
}

/**
 * Checks the URL bar's current value against the known magic phrases and fires (toggles)
 * the matching mode. Returns true if it matched — callers should skip the real send in that
 * case, since none of these phrases are real URLs.
 */
export function tryTriggerEasterEgg(url: string): boolean {
  const trigger = EASTER_EGGS[url.trim().toLowerCase()]
  if (!trigger) return false
  trigger()
  return true
}
