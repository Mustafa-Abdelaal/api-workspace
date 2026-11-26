/*
 * The effect catalogue. ONE place: name -> { group, label, notes, wanderer(c), duelist(c) | both(c), dom }.
 * group "current" = the nine shipped kinds (kinds.ts). group "new" = proposed.
 * c is the context built in fx.js: c.W / c.D (world), c.lvl (0 current, 1 bold, 2 go crazy), c.x/c.y/c.w/c.h
 * (target centre and size), c.opts, and the primitives (bits, ring, frame, brackets, slash, speed, ...).
 * Every primitive already scales with the level, so an effect only says WHAT happens, not how big.
 * Porting to the app: each entry becomes a case in kinds.ts spawn() and a call to playEffect(el, kind).
 */
;(function () {
  'use strict'
  const R = FX.register
  const rnd = FX.rnd
  const HEAVY_STROKE = [8, 13]
  const HEAVY_SHARD = [4, 8]
  const METHOD_COL = { GET: '#3b82f6', POST: '#22c55e', PUT: '#eab308', PATCH: '#f97316', DELETE: '#ef4444' }
  const pop = (c, el, frames, ms) => el && c.anim(el, frames, ms)
  const POP_IN = [
    { transform: 'scale(.7) translateY(6px)', opacity: 0 },
    { transform: 'scale(1.07)', opacity: 1, offset: 0.6 },
    { transform: 'none', opacity: 1 },
  ]

  // ====================================================================== CURRENT (the shipped nine)
  R('send-ok', {
    group: 'current',
    label: 'Send OK',
    at: '#send',
    notes: {
      trigger: 'A request comes back 2xx/3xx; plays on the Send button.',
      wanderer: 'Terracotta brush flicks and sand puffs, on twos.',
      duelist: 'Cyan shards and gold sparks, smooth.',
      freq: 'often',
      tire: 'Shipped level is fine for hours. Bold is fine. Go crazy (ring, speed lines, flash on every Send) is too much: Send is the most pressed button.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(10); i++) c.stroke(c.x, c.y, c.accent, 0.2, 0.4)
        for (let i = 0; i < c.n(8); i++) c.puff(c.x, c.y, c.dust)
      } else {
        for (let i = 0; i < c.n(14); i++) c.shard(c.x, c.y, c.accent, 0.25, 0.45)
        for (let i = 0; i < c.n(8); i++) c.spark(c.x, c.y, c.trim)
      }
      c.boost({ ring: 1, frame: 1, speed: 2, flash: 2, text: 'シュッ!', letter: 2 })
    },
  })

  R('send-fail', {
    group: 'current',
    label: 'Send failed',
    at: '#send',
    notes: {
      trigger: 'A request comes back 4xx/5xx or errors; plays on the Send button and shakes it.',
      wanderer: 'Long heavy ink strokes in the danger red and dark dust; the button shakes.',
      duelist: 'Big red shards and two flickering glitch scan lines; the button shakes.',
      freq: 'often',
      tire: 'Failures repeat while debugging (ten Sends in a row). Bold is OK; Go crazy adds impact frame and screen shake on every error, which would wear a debugging user out fast.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(14); i++) c.stroke(c.x, c.y, c.danger, 0.3, 0.5, { size: rnd(...HEAVY_STROKE) })
        for (let i = 0; i < c.n(10); i++) c.puff(c.x, c.y, c.deep)
      } else {
        for (let i = 0; i < c.n(20); i++) c.shard(c.x, c.y, c.danger, 0.35, 0.55, { size: rnd(...HEAVY_SHARD) })
        for (let i = 0; i < 4; i++) c.scanline(c.x, c.y + (i % 2 === 0 ? 16 : -16), 140)
      }
      if (c.el) c.shakeEl(c.el, 4)
      c.boost({ colour: c.danger, ring: 1, frame: 1, shake: 1, speed: 2, impact: 2, chroma: 2, splash: 2, text: 'ガッ!', letter: 2 })
    },
  })

  R('save', {
    group: 'current',
    label: 'Save',
    at: '#save-btn',
    notes: {
      trigger: 'Save button pressed (or the Save status flips to Saved).',
      wanderer: 'A few dust puffs and four short flicks.',
      duelist: 'Eight shards and six sparks.',
      freq: 'often',
      tire: 'Fine at every level except Go crazy lettering; keep it to a ring at most.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(6); i++) c.puff(c.x, c.y, c.dust)
        for (let i = 0; i < c.n(4); i++) c.stroke(c.x, c.y, c.accent, 0.15, 0.25)
      } else {
        for (let i = 0; i < c.n(8); i++) c.shard(c.x, c.y, c.accent, 0.15, 0.3)
        for (let i = 0; i < c.n(6); i++) c.spark(c.x, c.y, c.trim)
      }
      c.boost({ ring: 1, frame: 1, speed: 2, text: 'ピッ!', letter: 2 })
    },
  })

  R('run-charge', {
    group: 'current',
    label: 'Step charge',
    at: '.step',
    notes: {
      trigger: 'A Workflow step finishes (once per step, five times in a five-step run).',
      wanderer: 'Eight dust strokes gather inward onto the step.',
      duelist: 'Eight cyan shards gather inward onto the step.',
      freq: 'often',
      tire: 'It is the one effect that repeats back to back in a long run. Keep it small at every level; a ring on top is the limit.',
    },
    both(c) {
      for (let i = 0; i < c.n(8); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 32, 240, c.W ? 'stroke' : 'shard')
      c.boost({ brackets: 1, ring: 2, ringGrow: 20 })
    },
  })

  R('run-pass', {
    group: 'current',
    label: 'Run passed',
    at: '#run-banner',
    notes: {
      trigger: 'A Workflow run finishes with every step passing; plays on the result banner with lettering.',
      wanderer: 'Fourteen accent strokes, ten dust puffs, ink lettering ズバッ! tilted.',
      duelist: 'Sixteen cyan shards, ten gold sparks, glowing lettering ズバッ!.',
      freq: 'rare',
      tire: 'Rare enough to stay at Go crazy; the win moment deserves it. Anime opening adds a 勝利 / VICTORY title card and a half-second freeze frame: fine for a run that took a minute, tiring if runs are short and many.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(14); i++) c.stroke(c.x, c.y, c.accent, 0.25, 0.45)
        for (let i = 0; i < c.n(10); i++) c.puff(c.x, c.y, c.dust)
      } else {
        for (let i = 0; i < c.n(16); i++) c.shard(c.x, c.y, c.accent, 0.25, 0.45)
        for (let i = 0; i < c.n(10); i++) c.spark(c.x, c.y, c.trim)
      }
      c.letter('ズバッ!', c.x, c.y)
      c.boost({ ring: 1, frame: 1, speed: 1, flash: 2, splash: 2, impact: 2, art: 1, sweep: 1, title: ['勝利', 'VICTORY'], freeze: 520 })
    },
  })

  R('run-fail', {
    group: 'current',
    label: 'Run failed',
    at: '#run-banner',
    notes: {
      trigger: 'A Workflow run ends with a failure; plays on the result banner with lettering and shakes it.',
      wanderer: 'Heavy red ink strokes, dark dust, ink lettering ガシャン!; banner shakes.',
      duelist: 'Big red shards, two glitch scan lines, glowing lettering ガシャン!; banner shakes.',
      freq: 'rare',
      tire: 'Rare, so Go crazy is acceptable; but a screen shake plus chromatic split on a red run seen 30 times a day starts to feel like punishment. Anime opening adds a 敗北 / DEFEAT card and freeze: great the first week, hostile during a bad day.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(16); i++) c.stroke(c.x, c.y, c.danger, 0.3, 0.55, { size: rnd(...HEAVY_STROKE) })
        for (let i = 0; i < c.n(12); i++) c.puff(c.x, c.y, c.deep)
      } else {
        for (let i = 0; i < c.n(24); i++) c.shard(c.x, c.y, c.danger, 0.35, 0.55, { size: rnd(...HEAVY_SHARD) })
        for (let i = 0; i < 4; i++) c.scanline(c.x, c.y + (i % 2 === 0 ? 16 : -16), 140)
      }
      c.letter('ガシャン!', c.x, c.y)
      if (c.el) c.shakeEl(c.el, 4)
      c.boost({ colour: c.danger, ring: 1, frame: 1, shake: 1, speed: 1, impact: 2, chroma: 2, splash: 2, art: 1, title: ['敗北', 'DEFEAT'], freeze: 600 })
    },
  })

  R('toast', {
    group: 'current',
    label: 'Toast',
    at: '.toast:last-child',
    notes: {
      trigger: 'A toast message appears.',
      wanderer: 'Six dust puffs kicking up from the toast’s lower edge.',
      duelist: 'Two scan lines framing the toast and four sparks.',
      freq: 'often',
      tire: 'Toasts are frequent; keep them quiet. Bold ring is the most I would ship.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(6); i++)
          c.puff(c.x, c.y + 16, c.deep, { y0: c.y + 16, vx: rnd(0.06, 0.12) * (Math.random() < 0.5 ? -1 : 1) * c.k.speed, vy: rnd(-0.02, 0) * c.k.speed, gravity: -0.0001, life: 320 })
      } else {
        for (let i = 0; i < 2; i++) c.scanline(c.x, c.y + (i === 0 ? 20 : -20), 90)
        for (let i = 0; i < c.n(4); i++) c.spark(c.x, c.y, c.trim, { life: 220 })
      }
      c.boost({ frame: 1, ring: 2, ringGrow: 24 })
    },
  })

  R('tick', {
    group: 'current',
    label: 'Tick',
    at: '.kv-row .chk',
    notes: {
      trigger: 'A checkbox is ticked (Required, Nullable, a key-value row).',
      wanderer: 'Four tiny flicks and one dust puff.',
      duelist: 'Four tiny shards and one spark.',
      freq: 'constant',
      tire: 'Checkboxes get clicked hundreds of times a day. Shipped size only; anything bigger gets annoying.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(4); i++) c.stroke(c.x, c.y, c.accent, 0.12, 0.2, { size: rnd(4, 6), life: 220 })
        for (let i = 0; i < c.n(1); i++) c.puff(c.x, c.y, c.dust)
      } else {
        for (let i = 0; i < c.n(4); i++) c.shard(c.x, c.y, c.accent, 0.12, 0.2, { size: rnd(2, 4), life: 220 })
        for (let i = 0; i < c.n(1); i++) c.spark(c.x, c.y, c.trim)
      }
      c.boost({ ring: 1, ringGrow: 16, frame: 2 })
    },
  })

  R('theme', {
    group: 'current',
    label: 'Theme switch',
    at: '#avatar',
    notes: {
      trigger: 'Toggle theme in the account menu (Search everywhere too).',
      wanderer: 'Dust puffs and strokes, ink lettering シュン!.',
      duelist: 'Three wide scan lines sweeping, shards, sparks, glowing lettering シュン!.',
      freq: 'rare',
      tire: 'Rare; Go crazy is fine (it is a delight moment), once per switch. The Anime opening title card (新世界) is the best use of a title card in the whole demo.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(12); i++) c.puff(c.x, c.y, c.dust)
        for (let i = 0; i < c.n(8); i++) c.stroke(c.x, c.y, c.accent, 0.2, 0.4)
      } else {
        for (let i = 0; i < 3; i++) c.scanline(c.x, c.y + (i - 1) * 24, 220, { life: 200 })
        for (let i = 0; i < c.n(10); i++) c.shard(c.x, c.y, c.accent, 0.2, 0.4)
        for (let i = 0; i < c.n(6); i++) c.spark(c.x, c.y, c.trim)
      }
      c.letter('シュン!', c.x, c.y)
      if (c.lvl >= 1) {
        // The new world sweeps across the whole window.
        const H = innerHeight
        for (let i = 0; i < 4; i++) c.slash(-20, H * (0.15 + i * 0.22), innerWidth + 20, H * (0.15 + i * 0.22) - 30, { w: c.W ? 9 : 3, delay: i * 50, life: 520, alpha: 0.7 })
      }
      c.boost({ ring: 1, ringGrow: 60, flash: 2, speed: 2, impact: 2, art: 1, title: ['新世界', 'A NEW WORLD'] })
    },
  })

  // ====================================================================== NEW: tabs
  R('tab-switch', {
    group: 'new',
    label: 'Tab switch',
    at: '.rtab:last-child',
    minGap: 60,
    notes: {
      trigger: 'Clicking another request tab (or Ctrl+Tab).',
      wanderer: 'An ink brush swipe travels along the tab bar from the old tab to the new one, a dust puff lands on the new tab.',
      duelist: 'A glowing cyan slash with a gold afterline travels from old to new tab, a spark puff lands.',
      freq: 'often',
      tire: 'Tab switching is done constantly. Bold is a nice touch; at Go crazy (ring, speed lines, frame) it would be tiring by lunchtime. I would ship only the swipe.',
    },
    both(c) {
      const fr = c.opts.from && c.opts.from.getBoundingClientRect()
      const y = c.rect.bottom - 2
      const x0 = fr ? fr.left + fr.width / 2 : c.rect.left - 40
      c.slash(x0, y, c.x, y, { w: c.W ? 4 : 2.4 })
      if (c.D) c.slash(x0, y - 2, c.x, y - 2, { w: 1, colour: c.trim, delay: 40 })
      c.bits(c.x, y - 2, { n: 5, speed: [0.1, 0.25], cap: 360 })
      c.boost({ y, ring: 2, ringGrow: 26, frame: 2 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scale(.94)' }, { transform: 'scale(1.04)', offset: 0.55 }, { transform: 'none' }], 220)
    },
  })

  R('tab-open', {
    group: 'new',
    label: 'Tab open',
    at: '.rtab:last-child',
    notes: {
      trigger: 'A new request tab opens (plus button, endpoint click, Search result).',
      wanderer: 'The tab pops in; an ink dash runs along its top edge with a small burst of flicks.',
      duelist: 'The tab pops in; two scan lines flick top and bottom and shards fan out.',
      freq: 'often',
      tire: 'Fine: opening a tab is a deliberate act. Go crazy brackets + speed lines would be too much past the first hour.',
    },
    both(c) {
      if (c.W) c.slash(c.rect.left, c.rect.top + 2, c.rect.right, c.rect.top + 2, { w: 3 })
      else {
        c.scanline(c.x, c.rect.top, c.w + 20)
        c.scanline(c.x, c.rect.bottom, c.w + 20)
      }
      c.bits(c.x, c.y, { n: 6, cap: 420 })
      c.boost({ ring: 1, ringGrow: 22, brackets: 2, speed: 2, speedR: 70 })
    },
    dom(c) {
      pop(c, c.el, POP_IN, 280)
    },
  })

  R('tab-close', {
    group: 'new',
    label: 'Tab close',
    at: '.rtab:last-child',
    notes: {
      trigger: 'Closing a request tab (x or middle click).',
      wanderer: 'Two ink strokes cross the tab out (an X) while dust puffs drop away.',
      duelist: 'The tab shatters into falling cyan and red shards with a flicker.',
      freq: 'often',
      tire: 'Mildly fun the first day. Closing five tabs at the end of a session at Go crazy is noisy; keep to Bold.',
    },
    both(c) {
      const { left, right, top, bottom } = c.rect
      if (c.W) {
        c.slash(left, top, right, bottom, { w: 3.2 })
        c.slash(right, top, left, bottom, { w: 3.2, delay: 70 })
        for (let i = 0; i < c.n(7); i++) c.puff(c.x + rnd(-c.w / 3, c.w / 3), c.y, c.deep, { gravity: 0.0001, vy: 0.02, life: 400 })
      } else {
        for (let i = 0; i < c.n(14); i++)
          c.shard(c.x + rnd(-c.w / 3, c.w / 3), c.y, i % 3 === 0 ? c.danger : c.accent, 0.08, 0.3, { gravity: 0.0006, size: rnd(2, 5), life: 380 })
        c.scanline(c.x, c.y, c.w + 30)
      }
      c.boost({ colour: c.danger, splash: 2, speed: 2, speedR: 80 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.8)', opacity: 0 }], 170)
    },
  })

  // ====================================================================== NEW: typing and focus
  R('type-key', {
    group: 'new',
    label: 'Typing (per key)',
    at: '#url',
    minGap: 40,
    notes: {
      trigger: 'Every key typed in the URL input and other inputs (rate limited to one per 40 ms).',
      wanderer: 'A tiny ink fleck and a dust speck float up from the caret, on twos.',
      duelist: 'A micro shard and a gold spark pop off the caret.',
      freq: 'constant',
      tire: 'The most annoying candidate by far at Go crazy: it plays on every keystroke for hours, right where the user is looking. Bold is borderline; the shipped-size dot is the most I would ever ship, and it needs its own off switch.',
    },
    both(c) {
      const cap = 320
      for (let i = 0; i < c.n(1); i++) {
        if (c.W) c.stroke(c.x, c.y, c.accent, 0.08, 0.16, { size: rnd(4, 7), life: 200, gravity: -0.0002 }, cap)
        else c.shard(c.x, c.y, c.accent, 0.1, 0.2, { size: rnd(2, 4), life: 200, gravity: -0.0002 }, cap)
      }
      for (let i = 0; i < c.n(1); i++) {
        if (c.W) c.puff(c.x, c.y, c.dust, { life: 240, size: 2, gravity: -0.0003 }, cap)
        else c.spark(c.x, c.y, c.trim, { life: 200, gravity: -0.0003 }, cap)
      }
      if (c.lvl >= 2) c.ring(c.x, c.y, { r: 2, grow: 12, life: 240, round: true })
      // The typed glyph floats up off the caret in ink (Wanderer) or HUD cyan (Duelist).
      if (c.lvl >= 1 && c.opts.ch) c.raw('text', c.x, c.y - 4, c.accent, { text: c.opts.ch, size: 11 + c.lvl * 2, vy: -0.05, life: c.lf(260, 520), angle: c.W ? rnd(-0.3, 0.3) : 0, outline: c.W ? c.bg : undefined, glow: c.D ? c.accent : undefined, jitter: c.W ? 0.8 : 0 })
    },
  })

  R('type-enter', {
    group: 'new',
    label: 'Enter in an input',
    at: '#url',
    notes: {
      trigger: 'Pressing Enter in the URL input (and other single-line inputs).',
      wanderer: 'A bold ink slash runs under the input, with a ring and a burst of flicks at the caret.',
      duelist: 'A scan line sweeps the input, a ring and shards fire at the caret.',
      freq: 'often',
      tire: 'Fine through Bold. Go crazy frame + shake on a plain Enter would make form-filling feel like a game; I would cap at the slash and burst.',
    },
    both(c) {
      const cx = c.opts.cx != null ? c.opts.cx : c.x
      const { left, right, bottom } = c.rect
      c.slash(left + 4, bottom - 1, right - 4, bottom - 1, { w: c.W ? 4 : 2.2 })
      c.ring(cx, c.y, { r: 4, grow: 26, life: c.lf(300, 560) })
      c.bits(cx, c.y, { n: 8, speed: [0.15, 0.35], cap: 480 })
      c.boost({ frame: 1 })
      if (c.lvl >= 2 && c.el) c.shakeEl(c.el, 3)
    },
  })

  R('focus-ignite', {
    group: 'new',
    label: 'Focus ignite',
    at: '#url',
    minGap: 250,
    notes: {
      trigger: 'An input receives focus.',
      wanderer: 'An ink brush underline is drawn left to right under the field.',
      duelist: 'A cyan glow line charges along the bottom edge and corner brackets close in.',
      freq: 'constant',
      tire: 'Fires on every Tab/click into any field. At Bold it is a pleasant underline; at Go crazy the brackets and frame would flicker constantly while tabbing through forms.',
    },
    both(c) {
      const { left, right, bottom } = c.rect
      c.slash(left + 2, bottom, right - 2, bottom, { w: c.W ? 3.2 : 2, life: c.lf(260, 520) })
      if (c.D) c.brackets(c.x, c.y, c.w, c.h, { grow: 8, life: c.lf(260, 500) })
      c.boost({ frame: 2 })
    },
  })

  // ====================================================================== NEW: search everywhere
  R('search-open', {
    group: 'new',
    label: 'Search opens',
    at: '#palette-box',
    notes: {
      trigger: 'Ctrl+K or the search button opens Search everywhere.',
      wanderer: 'Three dust ripples spread from the search field and an ink swipe crosses the top edge.',
      duelist: 'Five scan lines sweep down the panel with a cyan ring from the field.',
      freq: 'often',
      tire: 'Search is opened dozens of times a day. Bold is fine as a short sweep; Go crazy flash and speed lines would be tiring.',
    },
    both(c) {
      const { left, right, top, bottom } = c.rect
      const fy = top + 28
      if (c.W) {
        for (let i = 0; i < 3; i++) c.ring(c.x, fy, { colour: c.dust, r: 10, grow: 90, delay: i * 70, life: c.lf(320, 600), noScale: true })
        c.slash(left, top + 1, right, top + 1, { w: 3.5 })
      } else {
        for (let i = 0; i < 5; i++) c.scanline(c.x, top + (i * (bottom - top)) / 5, c.w, { life: 220, delay: i * 40 })
        c.ring(c.x, fy, { r: 10, grow: 70 })
        c.slash(left, top + 1, right, top + 1, { w: 1.6 })
      }
      c.boost({ brackets: 1, speed: 2, flash: 2, speedR: 160 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scale(.95) translateY(-8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 200)
    },
  })

  R('search-key', {
    group: 'new',
    label: 'Search typing',
    at: '#palette-input',
    minGap: 35,
    notes: {
      trigger: 'Every key typed in Search everywhere.',
      wanderer: 'Ink flecks fly up from the caret.',
      duelist: 'Two gold sparks and a shard fly off the caret.',
      freq: 'constant',
      tire: 'Same problem as typing in the URL: constant and right under the eyes. Search is short-lived, so Bold is tolerable; Go crazy ring per key is not.',
    },
    both(c) {
      const cap = 340
      for (let i = 0; i < c.n(2); i++) {
        if (c.W) c.stroke(c.x, c.y, i ? c.accent : c.ink, 0.1, 0.22, { size: rnd(4, 8), gravity: -0.0003 }, cap)
        else c.spark(c.x, c.y, c.trim, { ...c.heading(0.1, 0.25), life: 240, gravity: -0.0003 }, cap)
      }
      if (c.D) c.shard(c.x, c.y, c.accent, 0.1, 0.2, { size: rnd(2, 4), life: 220 }, cap)
      if (c.lvl >= 2) c.ring(c.x, c.y, { r: 2, grow: 14, life: 240, round: true })
      if (c.lvl >= 1 && c.opts.ch) c.raw('text', c.x, c.y - 4, c.trim, { text: c.opts.ch, size: 11 + c.lvl * 2, vy: -0.05, life: c.lf(260, 520), angle: c.W ? rnd(-0.3, 0.3) : 0, outline: c.W ? c.bg : undefined, glow: c.D ? c.accent : undefined, jitter: c.W ? 0.8 : 0 })
    },
  })

  R('search-results', {
    group: 'new',
    label: 'Results appear',
    at: '#palette-list',
    notes: {
      trigger: 'The result list appears or changes after typing.',
      wanderer: 'Rows pop in one after another, each with an ink dash at its left edge.',
      duelist: 'Rows pop in staggered, a cyan scan line crosses each.',
      freq: 'often',
      tire: 'The list redraws on every key. Staggered pops on each keystroke at Bold/Go crazy would feel laggy (rows are never still); I would only stagger on first open.',
    },
    both(c) {
      const rows = (c.opts.rows || []).slice(0, 7)
      rows.forEach((row, i) => {
        const r = row.getBoundingClientRect()
        const y = r.top + r.height / 2
        const d = i * 45
        if (c.W) c.slash(r.left + 6, y, r.left + 28, y, { w: 2.4, delay: d, life: c.lf(220, 420) })
        else c.scanline(r.left + r.width / 2, y, r.width, { delay: d, life: c.lf(200, 360) })
        if (c.lvl >= 1) c.bits(r.left + 8, y, { n: 2, m: 0, delay: d, cap: 360 })
      })
    },
    dom(c) {
      ;(c.opts.rows || []).slice(0, 12).forEach((row, i) => {
        if (!row.animate) return
        row.animate(
          [{ opacity: 0, transform: 'translateY(8px) scale(.98)' }, { opacity: 1, transform: 'none' }],
          { duration: 200, delay: i * 40, easing: c.W ? 'steps(4,end)' : 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' },
        )
      })
    },
  })

  R('search-move', {
    group: 'new',
    label: 'Highlight moves',
    at: '#palette-list .prow',
    minGap: 50,
    notes: {
      trigger: 'Arrow Up/Down in Search everywhere moves the highlight.',
      wanderer: 'A short ink slash follows the highlight from the old row to the new one.',
      duelist: 'A cyan slash chases the highlight with a gold tick at the new row.',
      freq: 'constant',
      tire: 'Holding an arrow key repeats it 30 times a second; keep to the one slash. Go crazy bits per row would be a blur.',
    },
    both(c) {
      const fr = c.opts.from && c.opts.from.getBoundingClientRect()
      const x = c.rect.left + 16
      const y0 = fr ? fr.top + fr.height / 2 : c.y - 24
      c.slash(x, y0, x, c.y, { w: c.W ? 3.5 : 2, life: c.lf(220, 420) })
      if (c.D) c.spark(c.rect.left + 8, c.y, c.trim, { life: 200 }, 300)
      if (c.lvl >= 1) c.bits(c.rect.left + 10, c.y, { n: 2, m: 0, cap: 300 })
    },
  })

  R('search-choose', {
    group: 'new',
    label: 'Result chosen',
    at: '#palette-list .prow',
    notes: {
      trigger: 'Enter or click on a search result.',
      wanderer: 'A burst of ink strokes and dust from the chosen row with a ring.',
      duelist: 'Shards and sparks burst from the row, brackets lock on.',
      freq: 'often',
      tire: 'A decision moment, so a punchy burst is welcome; Go crazy lettering plus flash every time would be a lot after the hundredth search.',
    },
    both(c) {
      c.bits(c.x, c.y, { n: 12, speed: [0.25, 0.5] })
      c.ring(c.x, c.y, { r: 8, grow: 40 })
      c.boost({ brackets: 1, speed: 2, flash: 2, text: 'ピッ!', letter: 2 })
    },
  })

  // ====================================================================== NEW: sidebar
  R('folder-toggle', {
    group: 'new',
    label: 'Folder expand / collapse',
    at: '.frow',
    notes: {
      trigger: 'Expanding or collapsing a sidebar folder.',
      wanderer: 'An ink brush sweeps across the row (left to right on open, right to left on close) with dust behind it.',
      duelist: 'Two scan lines sweep the row with a spark at the chevron.',
      freq: 'often',
      tire: 'Fine as a sweep. Go crazy frame/ring on a chevron click is too much.',
    },
    both(c) {
      const open = c.opts.open !== false
      const { left, right } = c.rect
      const a = open ? left : right
      const b = open ? right : left
      if (c.W) {
        c.slash(a, c.y, b, c.y, { w: 5, life: c.lf(280, 560) })
        for (let i = 0; i < c.n(3); i++) c.puff(open ? left + 20 : right - 20, c.y, c.dust, { life: 320 }, 420)
      } else {
        c.slash(a, c.y - 3, b, c.y - 3, { w: 1.4 })
        c.slash(a, c.y + 3, b, c.y + 3, { w: 1.4, delay: 40 })
        c.spark(left + 14, c.y, c.trim, {}, 320)
      }
      c.boost({ frame: 2, ring: 2, ringGrow: 22 })
    },
  })

  R('endpoint-select', {
    group: 'new',
    label: 'Endpoint lock-on',
    at: '.erow',
    notes: {
      trigger: 'Selecting an endpoint in the sidebar.',
      wanderer: 'Four ink corner marks are drawn closing in on the row.',
      duelist: 'Cyan HUD brackets converge on the row and lock with a spark.',
      freq: 'often',
      tire: 'A very good effect because it is purposeful (you see what you picked). Go crazy speed lines would be too much.',
    },
    both(c) {
      c.brackets(c.x, c.y, c.w, c.h, { grow: 22 })
      c.bits(c.rect.left + 10, c.y, { n: 4, m: 0, cap: 360 })
      if (c.D) c.spark(c.rect.right - 8, c.y, c.trim, {}, 300)
      c.boost({ speed: 2, speedR: 90, flash: 2 })
    },
  })

  R('tree-hover', {
    group: 'new',
    label: 'Tree row hover',
    at: '.erow',
    minGap: 140,
    notes: {
      trigger: 'The pointer enters a sidebar row (rate limited).',
      wanderer: 'A short ink dash is drawn under the row’s start.',
      duelist: 'A flickering scan segment and one spark at the row’s edge.',
      freq: 'constant',
      tire: 'Hover is the other constant. Sliding the mouse down the tree would fire a dozen. At Go crazy the visual becomes noise. The sound is the round-two haptic tick, on by default at the owner’s request; every row retriggers it instantly.',
    },
    both(c) {
      const y = c.rect.bottom - 1
      if (c.W) c.slash(c.rect.left + 6, y, c.rect.left + 6 + 34 * (1 + c.lvl * 0.6), y, { w: 2, alpha: 0.7, life: c.lf(220, 380) })
      else {
        c.scanline(c.rect.left + 40, y, 80 + c.lvl * 40, { life: 180 })
        c.spark(c.rect.left + 6, c.y, c.trim, { life: 200, size: 1.5 }, 300)
      }
      if (c.lvl >= 2) c.ring(c.rect.left + 10, c.y, { r: 2, grow: 14, life: 260 })
    },
  })

  // ====================================================================== NEW: request panel
  R('method-change', {
    group: 'new',
    label: 'Method change',
    at: '#method',
    notes: {
      trigger: 'Choosing another HTTP method (GET, POST, PUT, PATCH, DELETE).',
      wanderer: 'Ink strokes and a ring in the new method’s colour; the select flashes that colour.',
      duelist: 'Shards in the method colour with a scan line; the select flashes that colour.',
      freq: 'often',
      tire: 'Colour is meaningful here (method colours), so the flash earns its place. Go crazy lettering of the verb every time is more than needed.',
    },
    both(c) {
      const col = c.opts.colour || c.accent
      const n = 10
      for (let i = 0; i < c.n(n); i++) {
        if (c.W) c.stroke(c.x, c.y, col, 0.2, 0.4)
        else c.shard(c.x, c.y, col, 0.25, 0.45)
      }
      if (c.W) for (let i = 0; i < c.n(5); i++) c.puff(c.x, c.y, c.dust)
      else c.scanline(c.x, c.y, 120)
      c.ring(c.x, c.y, { colour: col, r: 8, grow: 36 })
      const bar = c.opts.bar
      if (c.lvl >= 1 && bar) {
        const r = bar.getBoundingClientRect()
        c.frame(r.left + r.width / 2, r.top + r.height / 2, r.width, r.height, { colour: col, grow: 6 })
      }
      c.boost({ colour: col, flash: 2, flashColour: col, speed: 2, text: c.opts.name ? c.opts.name + '!' : undefined, letter: 2 })
    },
    dom(c) {
      const col = c.opts.colour || '#888888'
      if (c.el) c.anim(c.el, [{ boxShadow: `0 0 0 3px ${col}`, backgroundColor: col + '66' }, { boxShadow: '0 0 0 0 transparent' }], 380, 'ease-out')
    },
  })

  R('subtab-switch', {
    group: 'new',
    label: 'Sub-tab switch',
    at: '.subtab:nth-child(2)',
    minGap: 60,
    notes: {
      trigger: 'Params / Headers / Body / Auth (and Body / Headers in the response).',
      wanderer: 'A short ink swipe under the tab strip and a few flicks.',
      duelist: 'A thin cyan slash along the underline and two shards.',
      freq: 'often',
      tire: 'Same family as tab switch; keep it to the swipe. Anything more at Go crazy is noise.',
    },
    both(c) {
      const fr = c.opts.from && c.opts.from.getBoundingClientRect()
      const y = c.rect.bottom - 1
      const x0 = fr ? fr.left + fr.width / 2 : c.rect.left - 20
      c.slash(x0, y, c.x, y, { w: c.W ? 3 : 1.8 })
      c.bits(c.x, y - 2, { n: 3, cap: 320 })
      c.boost({ ring: 2, ringGrow: 20, frame: 2 })
    },
    dom(c) {
      const p = c.opts.panel
      if (p) c.anim(p, [{ opacity: 0.2, transform: 'translateX(8px)' }, { opacity: 1, transform: 'none' }], 200)
    },
  })

  R('send-hover', {
    group: 'new',
    label: 'Send hover (charge-up)',
    at: '#send',
    minGap: 700,
    notes: {
      trigger: 'The pointer enters the Send button.',
      wanderer: 'Dust strokes gather onto the button while it warms with an orange glow.',
      duelist: 'Cyan shards converge and the button pulses with a cyan glow.',
      freq: 'often',
      tire: 'Pleasant as a glow; the gathering particles every time you move across Send are tiring at Go crazy.',
    },
    both(c) {
      for (let i = 0; i < c.n(6); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 36, 260, c.W ? 'stroke' : 'shard')
      c.boost({ brackets: 1, ring: 2, ringGrow: 24 })
    },
    dom(c) {
      if (c.opts.replay && c.el) {
        c.el.classList.add('fx-charging')
        setTimeout(() => c.el.classList.remove('fx-charging'), 1100)
      }
    },
  })

  R('send-press', {
    group: 'new',
    label: 'Send press (squash)',
    at: '#send',
    notes: {
      trigger: 'Pressing the Send button down.',
      wanderer: 'The button squashes on twos; a dust ring puffs out.',
      duelist: 'The button squashes smoothly; a cyan ring and shards pop.',
      freq: 'often',
      tire: 'A squash is tactile and cheap; it should not annoy. Keep the particles small.',
    },
    both(c) {
      c.ring(c.x, c.y, { r: 6, grow: 26, life: c.lf(260, 500), colour: c.W ? c.dust : c.accent })
      c.bits(c.x, c.y, { n: 4, m: 0, cap: 360 })
      c.boost({ frame: 1, speed: 2, speedR: 80 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scale(1,1)' }, { transform: 'scale(1.07,.8)', offset: 0.3 }, { transform: 'scale(.97,1.1)', offset: 0.65 }, { transform: 'none' }], 260)
    },
  })

  R('response-slam', {
    group: 'new',
    label: 'Response arrives (slam)',
    at: '#status-banner',
    notes: {
      trigger: 'The response status banner appears after a Send (status coloured: 2xx accent, 3xx blue, 4xx amber, 5xx red).',
      wanderer: '2xx a gentle ink burst; 3xx a swipe; 4xx and 5xx heavy red or amber ink with a panel shake, big status number at Go crazy.',
      duelist: '2xx cyan frame and shards; 4xx/5xx heavy shards, panel shake, chromatic split and impact frame at Go crazy.',
      freq: 'often',
      tire: 'The 2xx slam is fine. Repeated 4xx/5xx (while debugging) at Go crazy with shake + chromatic split is the second most annoying thing in this demo.',
    },
    both(c) {
      const s = c.opts.status || 200
      const cls = s >= 500 ? 5 : s >= 400 ? 4 : s >= 300 ? 3 : 2
      const col = cls === 5 ? c.danger : cls === 4 ? '#eab308' : cls === 3 ? '#3b82f6' : c.accent
      const heavy = cls >= 4
      if (cls === 3) {
        c.slash(c.rect.left, c.y, c.rect.right, c.y, { colour: col, w: c.W ? 5 : 2.2 })
        c.bits(c.x, c.y, { n: 6, colour: col })
      } else {
        c.bits(c.x, c.y, {
          n: heavy ? (cls === 5 ? 20 : 15) : 10,
          colour: col,
          speed: heavy ? [0.35, 0.55] : [0.25, 0.45],
          size: heavy ? (c.W ? HEAVY_STROKE : HEAVY_SHARD) : null,
        })
        c.frame(c.x, c.y, c.w, c.h, { colour: col, grow: heavy ? 14 : 8 })
      }
      c.ring(c.x, c.y, { colour: col, r: 8, grow: heavy ? 60 : 38 })
      if (heavy && c.D) for (let i = 0; i < 4; i++) c.scanline(c.x, c.y + (i % 2 ? 14 : -14), 160, { life: 180 })
      if (heavy && c.opts.panel) c.shakeEl(c.opts.panel, cls === 5 ? 4 : 3)
      c.boost({ colour: col, brackets: 2, speed: heavy ? 1 : 2, text: String(s), letter: 2, shake: heavy ? 1 : undefined, shakeK: cls === 5 ? 1 : 0.6, splash: cls === 5 ? 2 : undefined, impact: cls === 5 ? 2 : undefined, chroma: cls === 5 ? 2 : undefined })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scale(1.35) translateY(-10px)', opacity: 0 }, { transform: 'scale(.97)', opacity: 1, offset: 0.55 }, { transform: 'none' }], 300)
    },
  })

  R('response-glitch', {
    group: 'new',
    label: 'Network error (static)',
    at: '#resp-panel',
    notes: {
      trigger: 'The request never got an answer (network error, timeout).',
      wanderer: 'Hand-scribbled ink static flickers over the response panel while it shakes.',
      duelist: 'Cyan and magenta glitch bars and scan lines flicker with a chromatic split; the panel shakes.',
      freq: 'rare',
      tire: 'Rare and informative (it says "this is not a normal error"). Keep at Go crazy; it is the one failure where a loud signal helps.',
    },
    both(c) {
      if (c.D) {
        c.glitch(c.x, c.y, c.w, c.h, { n: c.n(14) })
        for (let i = 0; i < 4; i++) c.scanline(c.x, c.rect.top + rnd(0, c.h), c.w, { life: 200, delay: rnd(0, 200) })
        if (c.lvl >= 1) c.chroma(300)
      } else {
        c.scribble(c.x, c.y, c.w, c.h, { n: c.n(14) })
        for (let i = 0; i < c.n(4); i++) c.puff(c.x + rnd(-c.w / 3, c.w / 3), c.y + rnd(-c.h / 4, c.h / 4), c.ink, { life: 300, size: 5 })
      }
      if (c.el) c.shakeEl(c.el, c.lvl >= 1 ? 6 : 3)
      c.boost({ colour: c.danger, shake: 2, shakeK: 0.5, text: 'ザザッ!', letter: 2 })
    },
  })

  R('copy-pop', {
    group: 'new',
    label: 'Copy confirm',
    at: '.copy-btn',
    notes: {
      trigger: 'Copying a value (response body, variable value).',
      wanderer: 'A small dust ring and three flicks float up.',
      duelist: 'A tiny cyan ring and gold sparks float up.',
      freq: 'often',
      tire: 'Tiny and confirming; fine at all levels. The Go crazy lettering is silly but rare.',
    },
    both(c) {
      c.ring(c.x, c.y, { r: 3, grow: 16, colour: c.W ? c.dust : c.accent, life: c.lf(240, 440) })
      for (let i = 0; i < c.n(3); i++) {
        if (c.W) c.stroke(c.x, c.y, c.accent, 0.08, 0.16, { size: rnd(4, 6), gravity: -0.0003 }, 380)
        else c.spark(c.x, c.y, c.trim, { gravity: -0.0003, life: 240 }, 380)
      }
      c.boost({ text: 'コピ!', letter: 2 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scale(1)' }, { transform: 'scale(1.35)', offset: 0.4 }, { transform: 'none' }], 240)
    },
  })

  // ====================================================================== NEW: rows
  R('row-add', {
    group: 'new',
    label: 'Row added',
    at: '.kv-row:last-of-type',
    notes: {
      trigger: 'Adding a row to a key-value editor (Params, Headers, Body fields).',
      wanderer: 'The row pops in; an ink line is drawn under it and dust puffs at the left.',
      duelist: 'The row pops in; a scan line sweeps across and brackets flick on.',
      freq: 'often',
      tire: 'Fine; it is a distinct, deliberate action. Go crazy burst stays acceptable.',
    },
    both(c) {
      const { left, right, bottom } = c.rect
      if (c.W) {
        c.slash(left, bottom - 1, right, bottom - 1, { w: 3 })
        for (let i = 0; i < c.n(4); i++) c.puff(left + 14, c.y, c.dust, { life: 340 }, 460)
      } else {
        c.scanline(c.x, c.y, c.w, { life: 220 })
        c.brackets(c.x, c.y, c.w, c.h, { grow: 12, life: c.lf(260, 520) })
        c.bits(left + 14, c.y, { n: 4, m: 2, cap: 420 })
      }
      c.boost({ ring: 1, ringGrow: 26, speed: 2, speedR: 80 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scaleY(.5)', opacity: 0, transformOrigin: 'top' }, { transform: 'none', opacity: 1, transformOrigin: 'top' }], 220)
    },
  })

  R('row-remove', {
    group: 'new',
    label: 'Row removed',
    at: '.kv-row:last-of-type',
    notes: {
      trigger: 'Deleting a row (trash button).',
      wanderer: 'A strike-through ink slash cuts the row, dust poofs away.',
      duelist: 'The row shatters into falling red shards with a scan flicker.',
      freq: 'often',
      tire: 'Fine through Bold; deleting 10 rows at Go crazy with splashes gets heavy. Cap at the strike/shatter.',
    },
    both(c) {
      const { left, right } = c.rect
      if (c.W) {
        c.slash(left, c.y + 3, right, c.y - 3, { w: 3.5, colour: c.danger })
        for (let i = 0; i < c.n(6); i++) c.puff(c.x + rnd(-c.w / 3, c.w / 3), c.y, c.deep, { life: 360 }, 480)
      } else {
        for (let i = 0; i < c.n(12); i++) c.shard(left + rnd(0, c.w), c.y, c.danger, 0.05, 0.25, { gravity: 0.0007, size: rnd(2, 5), life: 360 })
        c.scanline(c.x, c.y, c.w, { life: 200 })
      }
      c.boost({ colour: c.danger, splash: 2 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(18px)', opacity: 0 }], 170)
    },
  })

  R('untick', {
    group: 'new',
    label: 'Untick (implosion)',
    at: '.kv-row .chk',
    notes: {
      trigger: 'A checkbox is unticked.',
      wanderer: 'Dust flicks pull inward to the box and a ring shrinks into it.',
      duelist: 'Shards implode into the box with a shrinking ring.',
      freq: 'constant',
      tire: 'Same as tick: constant. Keep at the shipped-size implosion; larger is distracting.',
    },
    both(c) {
      for (let i = 0; i < c.n(5); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 22, 200, c.W ? 'stroke' : 'shard')
      c.ring(c.x, c.y, { r: 14, grow: -11, noScale: true, life: 220, colour: c.W ? c.dust : c.accent })
      c.boost({ ring: 2, ringGrow: -14 })
    },
  })

  R('row-pickup', {
    group: 'new',
    label: 'Drag: pick up',
    at: '.kv-row',
    notes: {
      trigger: 'Starting to drag a row by its grip handle.',
      wanderer: 'Ink ticks flick off the row’s corners and dust puffs under it.',
      duelist: 'HUD brackets lock on and sparks rise from the row.',
      freq: 'often',
      tire: 'Rare per day for most users; fine.',
    },
    both(c) {
      if (c.W) {
        for (let i = 0; i < c.n(4); i++) c.puff(c.x + rnd(-c.w / 3, c.w / 3), c.rect.bottom, c.dust, { life: 320 }, 440)
        for (const sx of [c.rect.left, c.rect.right]) for (let i = 0; i < c.n(2); i++) c.stroke(sx, c.y, c.ink, 0.1, 0.25, { size: rnd(5, 8), life: 240 })
      } else {
        c.brackets(c.x, c.y, c.w, c.h, { grow: 10 })
        for (let i = 0; i < c.n(4); i++) c.spark(c.x + rnd(-c.w / 3, c.w / 3), c.y, c.trim, { vy: -0.18, vx: 0, life: 280 }, 420)
      }
      c.boost({ speed: 2, speedR: 70 })
    },
  })

  R('row-drop', {
    group: 'new',
    label: 'Drag: drop',
    at: '.kv-row',
    notes: {
      trigger: 'Dropping a dragged row in its new position.',
      wanderer: 'A dust ring at the row’s bottom and short impact strokes.',
      duelist: 'A scan line and shards radiate from the landing edge.',
      freq: 'rare',
      tire: 'Rare; fine at any level.',
    },
    both(c) {
      const by = c.rect.bottom
      c.ring(c.x, by, { r: 6, grow: 60, colour: c.W ? c.dust : c.accent })
      if (c.W) for (let i = 0; i < c.n(6); i++) c.stroke(c.x + rnd(-c.w / 3, c.w / 3), by, c.ink, 0.1, 0.25, { size: rnd(5, 9), vy: rnd(0.05, 0.2), life: 240 })
      else {
        c.scanline(c.x, by, c.w, { life: 200 })
        for (let i = 0; i < c.n(8); i++) c.shard(c.x + rnd(-c.w / 3, c.w / 3), by, c.accent, 0.1, 0.3, { life: 280 })
      }
      c.boost({ shake: 2, shakeK: 0.4 })
    },
  })

  // ====================================================================== NEW: menus and dialogs
  R('menu-toggle', {
    group: 'new',
    label: 'Avatar menu open / close',
    at: '#avatar',
    notes: {
      trigger: 'Opening or closing the avatar menu.',
      wanderer: 'Open: an ink slash drops down the menu edge with dust from the avatar. Close: dust pulls back in.',
      duelist: 'Open: scan lines sweep down the menu with a cyan ring. Close: shards implode into the avatar.',
      freq: 'often',
      tire: 'A menu open is quick and fine at Bold. At Go crazy every menu open becomes an event; too much.',
    },
    both(c) {
      const open = c.opts.open !== false
      const m = c.opts.menu && c.opts.menu.getBoundingClientRect()
      if (open) {
        if (m) {
          if (c.W) c.slash(m.left + 2, m.top, m.left + 2, m.bottom, { w: 3 })
          else for (let i = 0; i < 4; i++) c.scanline(m.left + m.width / 2, m.top + (i * m.height) / 4, m.width, { life: 200, delay: i * 40 })
        }
        c.ring(c.x, c.y, { r: 8, grow: 34 })
        for (let i = 0; i < c.n(4); i++) c.bits(c.x, c.y, { n: 1, m: 1, cap: 360 })
      } else {
        for (let i = 0; i < c.n(6); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 28, 200, c.W ? 'stroke' : 'shard')
        if (m) c.slash(m.left + 2, m.bottom, m.left + 2, m.top, { w: 2, alpha: 0.7 })
      }
      c.boost({ frame: 2, speed: 2, speedR: 80 })
    },
    dom(c) {
      const m = c.opts.menu
      if (m && c.opts.open !== false) c.anim(m, [{ transform: 'scale(.92) translateY(-8px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 170)
    },
  })

  R('dialog-open', {
    group: 'new',
    label: 'Dialog opens',
    at: '#dialog-box',
    notes: {
      trigger: 'A dialog opens (Variables here).',
      wanderer: 'An ink frame is drawn growing out from the dialog; dust bursts at its four corners.',
      duelist: 'HUD brackets converge on the dialog corners with a scan line across its top.',
      freq: 'often',
      tire: 'Dialogs are frequent but deliberate; fine at Bold. Go crazy flash would tire.',
    },
    both(c) {
      if (c.W) {
        c.frame(c.x, c.y, c.w, c.h, { grow: 16, lw: 3 })
        for (const [px, py] of [[c.rect.left, c.rect.top], [c.rect.right, c.rect.top], [c.rect.left, c.rect.bottom], [c.rect.right, c.rect.bottom]]) c.puff(px, py, c.dust, { life: 360 }, 480)
      } else {
        c.brackets(c.x, c.y, c.w, c.h, { grow: 60, life: c.lf(320, 600) })
        c.scanline(c.x, c.rect.top, c.w, { life: 240 })
        c.ring(c.x, c.rect.top, { r: 6, grow: 60 })
      }
      c.boost({ speed: 2, speedR: 220, flash: 2 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'scale(.9)', opacity: 0 }, { transform: 'scale(1.015)', opacity: 1, offset: 0.7 }, { transform: 'none' }], 230)
    },
  })

  R('dialog-close', {
    group: 'new',
    label: 'Dialog closes',
    at: '#dialog-box',
    notes: {
      trigger: 'A dialog closes.',
      wanderer: 'The ink frame shrinks back and dust pulls inward.',
      duelist: 'The frame collapses and shards implode to the centre.',
      freq: 'often',
      tire: 'Closing should be faster than opening; keep it to the collapse. Go crazy extras on a close are annoying.',
    },
    both(c) {
      c.frame(c.x, c.y, c.w, c.h, { grow: -22, life: c.lf(240, 440), lw: c.W ? 3 : 2 })
      for (let i = 0; i < c.n(6); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 40, 220, c.W ? 'stroke' : 'shard')
      c.boost({ ring: 2, ringGrow: -40 })
    },
    dom(c) {
      pop(c, c.el, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.92)', opacity: 0 }], 160)
    },
  })

  // ====================================================================== NEW: global
  R('fx-power-up', {
    group: 'new',
    label: 'Anime effects ON (power-up)',
    at: '#fx-switch',
    notes: {
      trigger: 'Turning the Anime effects switch on.',
      wanderer: 'Dust and ink gather onto the switch, then burst with two rings and ゴゴゴ lettering.',
      duelist: 'Cyan shards gather, then burst; two rings and a window-wide scan line fire.',
      freq: 'rare',
      tire: 'Once a day at most. Go crazy is perfect here; Anime opening adds the 覚醒 / AWAKENING title card.',
    },
    both(c) {
      for (let i = 0; i < c.n(14); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 70, 300, c.W ? 'stroke' : 'shard')
      c.bits(c.x, c.y, { n: 16, speed: [0.3, 0.55], delay: 300 })
      c.ring(c.x, c.y, { r: 8, grow: 50, delay: 300 })
      c.ring(c.x, c.y, { r: 8, grow: 110, delay: 360, colour: c.W ? c.ink : c.trim })
      if (c.D) c.scanline(innerWidth / 2, c.y, innerWidth, { life: 260, delay: 300 })
      if (c.lvl >= 1) c.flash({ delay: 300, a0: c.W ? 0.25 : 0.16 })
      if (c.lvl >= 1) c.letter('ゴゴゴ!', c.x, c.y, { delay: 300 })
      if (c.lvl >= 2) {
        c.speed(c.x, c.y, { n: 18, r1: 160, delay: 300 })
        setTimeout(() => c.impact(), 300)
      }
      if (c.lvl >= 3) {
        c.art(c.x, c.y, c.accent)
        c.title('覚醒', 'AWAKENING')
      }
    },
  })

  R('scroll-bump', {
    group: 'new',
    label: 'Scroll edge bump',
    at: '#tree',
    minGap: 600,
    notes: {
      trigger: 'Scrolling past the top or bottom of a scrollable area (sidebar, response body).',
      wanderer: 'A row of dust puffs rises at the edge and the content gives a small rubber bump.',
      duelist: 'A flickering cyan scan line lights up the edge with sparks bouncing off it; content bumps.',
      freq: 'rare',
      tire: 'Only when you hit the end; a small thing and probably welcome. Fine at Bold, tiring at Go crazy if you scroll a lot.',
    },
    both(c) {
      const top = c.opts.edge === 'top'
      const y = top ? c.rect.top + 1 : c.rect.bottom - 1
      if (c.W) for (let i = 0; i < c.n(6); i++) c.puff(c.rect.left + (c.w * (i + 0.5)) / c.n(6), y, c.dust, { vy: top ? 0.05 : -0.05, vx: 0, life: 320 }, 460)
      else {
        c.scanline(c.x, y, c.w, { life: 220 })
        for (let i = 0; i < c.n(4); i++) c.spark(c.rect.left + rnd(0, c.w), y, c.trim, { vy: top ? 0.15 : -0.15, vx: rnd(-0.05, 0.05), life: 260 }, 400)
      }
      c.boost({ speed: 2, speedR: 60 })
    },
    dom(c) {
      const inner = c.el && c.el.firstElementChild
      if (inner) c.anim(inner, [{ transform: `translateY(${c.opts.edge === 'top' ? 9 : -9}px)` }, { transform: 'none' }], 320, 'cubic-bezier(.3,1.8,.5,1)')
    },
  })

  R('run-start', {
    group: 'new',
    label: 'Run starts',
    at: '#run-pass-btn',
    notes: {
      trigger: 'Starting a Workflow run.',
      wanderer: 'Ink speed lines flick off the Run button with dust.',
      duelist: 'Shards converge on the button, then two scan lines fire.',
      freq: 'often',
      tire: 'A run is deliberate. Fine at every level.',
    },
    both(c) {
      if (c.W) {
        c.speed(c.x, c.y, { n: 8, r1: 60, colour: c.ink })
        for (let i = 0; i < c.n(4); i++) c.puff(c.x, c.y, c.dust)
      } else {
        for (let i = 0; i < c.n(6); i++) c.converge(c.x, c.y, c.accent, 36, 220, 'shard')
        for (let i = 0; i < 2; i++) c.scanline(c.x, c.y + (i ? 12 : -12), 120, { delay: 200 })
      }
      c.boost({ ring: 1, frame: 1, speed: 2, speedR: 100 })
    },
  })
})()
