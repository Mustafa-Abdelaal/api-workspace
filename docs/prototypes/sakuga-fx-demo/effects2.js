/*
 * Round two catalogue: everyday and "feature" moments. Same registry (FX.register), same rules as effects.js.
 * Every entry: group "new", notes {trigger, wanderer, duelist, freq, tire}, both worlds drawn via c.W / c.D branches
 * or world-adaptive primitives (c.slash is a brush in Wanderer and a glowing blade in Duelist, c.ring an enso or a hexagon).
 */
;(function () {
  'use strict'
  const R = FX.register
  const rnd = FX.rnd
  const popFrames = (from) => [{ transform: `scale(${from})`, opacity: 0 }, { transform: 'scale(1.06)', opacity: 1, offset: 0.6 }, { transform: 'none', opacity: 1 }]
  const checkMark = (c, x, y, col, s = 1) => {
    c.slash(x - 9 * s, y + 0 * s, x - 3 * s, y + 6 * s, { w: (c.W ? 3.2 : 2) * s, colour: col, bend: 0, life: c.lf(240, 480) })
    c.slash(x - 3 * s, y + 6 * s, x + 10 * s, y - 8 * s, { w: (c.W ? 3.6 : 2.2) * s, colour: col, bend: 0, delay: 70, life: c.lf(260, 520) })
  }
  const topbar = () => document.getElementById('topbar')

  // ====================================================================== environments and variables
  R('env-switch', {
    group: 'new',
    label: 'Environment switch',
    at: '#env-btn',
    notes: {
      trigger: 'Choosing another environment (Local, Staging, Production) in the top bar.',
      wanderer: 'An ink brush band sweeps the top bar in the environment’s colour; Production gets heavy red strokes and dust.',
      duelist: 'A HUD blade sweeps the top bar in the environment colour with a hex ring on the pill; Production adds red glitch scan lines.',
      freq: 'rare',
      tire: 'Rare and genuinely useful: a red Production flash is a safety feature, not decoration. Keep it at every level.',
    },
    both(c) {
      const col = c.opts.colour || c.accent
      const tb = topbar().getBoundingClientRect()
      const y = tb.top + tb.height / 2
      c.slash(tb.left, y, tb.right, y, { colour: col, w: c.W ? 16 : 4, life: c.lf(300, 600), alpha: c.opts.prod ? 0.9 : 0.55 })
      c.ring(c.x, c.y, { colour: col, r: 8, grow: 44 })
      c.bits(c.x, c.y, { n: c.opts.prod ? 14 : 8, colour: col, speed: [0.25, 0.5], size: c.opts.prod ? (c.W ? [8, 13] : [4, 8]) : null })
      if (c.opts.prod && c.D) for (let i = 0; i < 4; i++) c.scanline(tb.left + tb.width / 2, tb.top + i * 10, tb.width, { life: 200, delay: i * 40 })
      if (c.opts.prod) c.shakeEl(topbar(), 3)
      c.boost({ colour: col, brackets: 1, flash: c.opts.prod ? 2 : 3, flashColour: col, speed: 2, text: c.opts.name ? c.opts.name + '!' : undefined, letter: 2 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'scale(1.18)' }, { transform: 'none' }], 260)
    },
  })

  R('var-resolve', {
    group: 'new',
    label: 'Variable resolves',
    at: '#url',
    notes: {
      trigger: 'A {{variable}} in the URL gets a value (typed to the closing braces, or inserted with the chips under the URL).',
      wanderer: 'An ink check mark is brushed over the chip with a small enso ring.',
      duelist: 'HUD brackets lock onto the chip and a cyan check is drawn.',
      freq: 'often',
      tire: 'Reassuring the first dozen times, then it is noise: variables resolve constantly. Keep it as a tiny check; the loud versions would be too much.',
    },
    both(c) {
      const col = c.D ? c.accent : c.ink
      checkMark(c, c.x, c.y - 1, col, c.lvl >= 2 ? 1.3 : 1)
      c.ring(c.x, c.y, { r: 6, grow: 22, round: false })
      if (c.D) c.brackets(c.x, c.y, 62, 22, { grow: 14 })
      c.bits(c.x, c.y, { n: 5, speed: [0.12, 0.26], cap: 420 })
      c.boost({ speed: 2, speedR: 70 })
    },
  })

  R('var-missing', {
    group: 'new',
    label: 'Missing variable warning',
    at: '#url',
    notes: {
      trigger: 'A {{variable}} with no value for this environment appears in the request.',
      wanderer: 'A wobbly amber ink underline scribbles under the chip, the field gives a short shake.',
      duelist: 'An amber warning triangle is drawn in HUD blades, hazard glitch bars flicker, the field shakes.',
      freq: 'rare',
      tire: 'Rare and it prevents a real mistake (sending an empty value). I would keep it even at Go crazy; make it the loudest of the everyday effects.',
    },
    both(c) {
      const amber = '#eab308'
      if (c.W) {
        for (let i = 0; i < 4; i++) c.slash(c.x - 34 + i * 17, c.y + 9, c.x - 17 + i * 17, c.y + (i % 2 ? 4 : 13), { colour: amber, w: 3, bend: 0, delay: i * 40, life: c.lf(240, 460) })
        for (let i = 0; i < c.n(5); i++) c.stroke(c.x, c.y, amber, 0.15, 0.3, { size: rnd(6, 10) })
      } else {
        const t = [c.x, c.y - 16, c.x - 15, c.y + 10, c.x + 15, c.y + 10]
        c.slash(t[0], t[1], t[2], t[3], { colour: amber, w: 2.2, bend: 0 })
        c.slash(t[2], t[3], t[4], t[5], { colour: amber, w: 2.2, bend: 0, delay: 40 })
        c.slash(t[4], t[5], t[0], t[1], { colour: amber, w: 2.2, bend: 0, delay: 80 })
        c.glitch(c.x, c.y, 120, 26, { n: 8 })
        for (let i = 0; i < c.n(6); i++) c.shard(c.x, c.y, amber, 0.2, 0.4)
      }
      c.raw('text', c.x, c.y - 24, amber, { text: '!', size: 20, life: c.lf(380, 700), angle: 0, glow: c.D ? amber : undefined, outline: c.W ? c.bg : undefined })
      if (c.opts.input) c.shakeEl(c.opts.input, 3)
      c.boost({ colour: amber, ring: 1, ringGrow: 40, flash: 3, flashColour: amber, shake: 2, shakeK: 0.35, speed: 2, speedR: 90 })
    },
  })

  // ====================================================================== Source Sync
  R('sync-push', {
    group: 'new',
    label: 'Sync push arrives',
    at: '#sync-badge',
    notes: {
      trigger: 'A Source Sync push lands (new or changed endpoints appear in the tree).',
      wanderer: 'Ink brush strokes stream in from the top right to the sidebar like paper slips; new rows pop with a ring.',
      duelist: 'A data packet blade streams in and shards converge on the sidebar; new rows lock on with brackets.',
      freq: 'rare',
      tire: 'A push happens a few times a day. This is a "something changed under you" signal, so loud is justified. Fine through Go crazy.',
    },
    both(c) {
      const mock = document.getElementById('mock').getBoundingClientRect()
      for (let i = 0; i < 3; i++) c.slash(mock.right - 30 - i * 30, mock.top + 50, c.x, c.y, { w: c.W ? 4 : 1.8, delay: i * 70, life: c.lf(320, 620), bend: c.W ? 0.18 : 0.04 })
      for (let i = 0; i < c.n(8); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 70, 320, c.W ? 'stroke' : 'shard', { delay: 180 })
      c.ring(c.x, c.y, { r: 6, grow: 40, delay: 300 })
      ;(c.opts.rows || []).forEach((row, i) => {
        const r = row.getBoundingClientRect()
        const d = 320 + i * 90
        c.frame(r.left + r.width / 2, r.top + r.height / 2, r.width, r.height, { delay: d, grow: 8 })
        c.bits(r.left + 14, r.top + r.height / 2, { n: 5, delay: d, cap: 420 })
      })
      c.boost({ speed: 2, speedR: 90, flash: 3, art: 1 })
    },
    dom(c) {
      ;(c.opts.rows || []).forEach((row, i) => row.animate && row.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 300 + i * 90, fill: 'backwards', easing: c.W ? 'steps(4,end)' : 'ease-out' }))
    },
  })

  R('sync-conflict', {
    group: 'new',
    label: 'Sync conflict',
    at: '.erow',
    notes: {
      trigger: 'A synced change collides with a local edit (the row gets a conflict marker).',
      wanderer: 'Two ink blades clash in an X over the row with a burst of amber and red strokes; the row shakes.',
      duelist: 'Red and cyan blades cross over the row with sparks and glitch bars; the row shakes.',
      freq: 'rare',
      tire: 'Rare and it needs a decision from the user, so it should be loud. Keep at every level.',
    },
    both(c) {
      const { left, right, top, bottom } = c.rect
      const a = c.W ? c.danger : c.danger
      const b = c.W ? '#b45309' : c.accent
      c.slash(left, top - 4, right, bottom + 4, { colour: a, w: c.W ? 5 : 2.4, bend: c.W ? 0.08 : 0 })
      c.slash(right, top - 4, left, bottom + 4, { colour: b, w: c.W ? 5 : 2.4, bend: c.W ? -0.08 : 0, delay: 60 })
      for (let i = 0; i < c.n(10); i++) {
        if (c.W) c.stroke(c.x, c.y, i % 2 ? a : b, 0.25, 0.5, { size: rnd(8, 13) })
        else c.spark(c.x, c.y, i % 2 ? a : c.trim, { ...c.heading(0.2, 0.5) })
      }
      if (c.D) c.glitch(c.x, c.y, c.w, c.h, { n: 8 })
      c.ring(c.x, c.y, { colour: a, r: 6, grow: 38, delay: 70 })
      if (c.el) c.shakeEl(c.el, 3)
      c.boost({ colour: a, shake: 2, shakeK: 0.4, speed: 2, speedR: 90, text: c.W ? 'ガキン!' : 'CLASH', letter: 2, impact: 3 })
    },
  })

  R('readiness-change', {
    group: 'new',
    label: 'Readiness count changes',
    at: '#sync-badge',
    notes: {
      trigger: 'The “Ready 3/8” count in the sidebar goes up or down.',
      wanderer: 'Up: ink flicks rise off the number with a ring. Down: dust and strokes sink.',
      duelist: 'Up: cyan sparks and a hex ring climb. Down: red shards drop and a ring implodes.',
      freq: 'often',
      tire: 'Changes while the user works through a checklist; small is right. Go crazy rings on every tick would be silly.',
    },
    both(c) {
      const up = c.opts.dir !== 'down'
      const col = up ? c.accent : c.danger
      for (let i = 0; i < c.n(6); i++) {
        const o = { gravity: up ? -0.0004 : 0.0005, vx: rnd(-0.06, 0.06) * c.k.speed, vy: up ? rnd(-0.12, -0.04) : rnd(0.02, 0.1), life: 340 }
        if (c.W) c.stroke(c.x, c.y, col, 0.1, 0.2, { ...o, size: rnd(5, 8) })
        else c.shard(c.x, c.y, col, 0.1, 0.2, { ...o, size: rnd(2, 5) })
      }
      c.ring(c.x, c.y, { colour: col, r: up ? 4 : 18, grow: up ? 26 : -14, noScale: !up, life: c.lf(280, 520) })
      c.boost({ colour: col, frame: 2, text: up ? '+1' : '-1', letter: 2 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'scale(1.25)' }, { transform: 'none' }], 260)
    },
  })

  // ====================================================================== import
  R('file-drop', {
    group: 'new',
    label: 'File dropped in',
    at: '#dropzone',
    notes: {
      trigger: 'A file is dropped onto the Import drop zone.',
      wanderer: 'A heavy ink stamp: ring, flat dust along the bottom and short impact strokes; the zone bounces.',
      duelist: 'HUD brackets snap onto the zone, shards fly out and a scan line crosses.',
      freq: 'rare',
      tire: 'Imports are rare. A loud thump is a good "got it" signal. Fine through Anime opening.',
    },
    both(c) {
      const by = c.rect.bottom
      c.ring(c.x, c.y, { r: 10, grow: 60 })
      if (c.W) {
        for (let i = 0; i < c.n(8); i++) c.puff(c.rect.left + rnd(0, c.w), by - 4, c.dust, { vy: -0.01, vx: rnd(-0.08, 0.08), life: 420 }, 600)
        for (let i = 0; i < c.n(6); i++) c.stroke(c.x, c.y, c.ink, 0.25, 0.5, { size: rnd(8, 14) })
      } else {
        c.brackets(c.x, c.y, c.w, c.h, { grow: 36 })
        c.scanline(c.x, c.y, c.w, { life: 220 })
        for (let i = 0; i < c.n(10); i++) c.shard(c.x, c.y, c.accent, 0.25, 0.5)
      }
      c.boost({ frame: 1, speed: 2, speedR: 130, shake: 2, shakeK: 0.4 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'scale(1.06)' }, { transform: 'scale(.98)', offset: 0.5 }, { transform: 'none' }], 300)
    },
  })

  R('import-done', {
    group: 'new',
    label: 'Import finished',
    at: '#import-result',
    notes: {
      trigger: 'An import completes and the result summary appears.',
      wanderer: 'A big ink check mark is brushed, petals and dust drift down.',
      duelist: 'A cyan check is cut by a blade, a hex ring expands and data shards rain down.',
      freq: 'rare',
      tire: 'Rare and a real success moment; the loudest version is fine here.',
    },
    both(c) {
      checkMark(c, c.x, c.y, c.D ? c.accent : c.ink, 2.2)
      c.ring(c.x, c.y, { r: 14, grow: 80, delay: 80 })
      c.bits(c.x, c.y, { n: 12, speed: [0.25, 0.5], delay: 100 })
      c.fall(c.n(10))
      c.boost({ flash: 3, speed: 2, speedR: 150, text: c.W ? 'ピシッ!' : 'DONE', letter: 2, art: 1, title: ['完了', 'IMPORT COMPLETE'] })
    },
    dom(c) {
      if (c.el) c.anim(c.el, popFrames(0.9), 300)
    },
  })

  // ====================================================================== account
  R('sign-in', {
    group: 'new',
    label: 'Sign in',
    at: '#login-card',
    notes: {
      trigger: 'Signing in (the very first sign-in of a session also gets the Anime opening “episode one” title card).',
      wanderer: 'The login card dissolves into dust, two ink bands part sideways like curtains.',
      duelist: 'HUD brackets collapse on the card with an unlock scan; a ring rises from the avatar.',
      freq: 'rare',
      tire: 'Once or twice a day. Fine at any level; the title card is only for the first sign-in.',
    },
    both(c) {
      const y = c.y
      c.slash(c.x, y, -40, y - 20, { w: c.W ? 26 : 5, colour: c.W ? c.ink : c.accent, alpha: 0.7, life: c.lf(360, 700) })
      c.slash(c.x, y, innerWidth + 40, y + 20, { w: c.W ? 26 : 5, colour: c.W ? c.ink : c.accent, alpha: 0.7, life: c.lf(360, 700) })
      if (c.W) for (let i = 0; i < c.n(12); i++) c.puff(c.x + rnd(-c.w / 2, c.w / 2), c.y + rnd(-c.h / 3, c.h / 3), c.dust, { life: 420 }, 640)
      else {
        c.brackets(c.x, c.y, c.w, c.h, { grow: 50 })
        for (let i = 0; i < 4; i++) c.scanline(c.x, c.rect.top + (i * c.h) / 4, c.w, { delay: i * 50, life: 220 })
      }
      c.ring(c.x, c.y, { r: 10, grow: 80 })
      c.bits(c.x, c.y, { n: 10, speed: [0.3, 0.55] })
      c.boost({ flash: 3, speed: 2, speedR: 200, art: c.opts.first ? 1 : undefined, title: c.opts.first ? ['開幕', 'EPISODE 1'] : undefined })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.9)', opacity: 0 }], 360)
    },
  })

  R('token-refresh', {
    group: 'new',
    label: 'Token refreshed',
    at: '#token-chip',
    notes: {
      trigger: 'The sign-in token refreshes (silently, in the background in the real app).',
      wanderer: 'A small ink enso circles the token chip and a puff of dust.',
      duelist: 'A hex ring and two sparks orbit into the chip.',
      freq: 'rare',
      tire: 'This is a background event the user did not ask for. It must stay tiny or be off: at anything above Bold I would call it intrusive.',
    },
    both(c) {
      c.ring(c.x, c.y, { r: 20, grow: -14, noScale: true, life: c.lf(300, 520) })
      for (let i = 0; i < c.n(4); i++) c.converge(c.x, c.y, c.W ? c.dust : c.trim, 26, 260, c.W ? 'stroke' : 'spark')
      c.boost({ frame: 3 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'scale(1.2)' }, { transform: 'none' }], 300)
    },
  })

  R('sign-out', {
    group: 'new',
    label: 'Sign out',
    at: '#avatar',
    notes: {
      trigger: 'Signing out; the login screen takes over.',
      wanderer: 'Two heavy ink curtains close from the sides and dust falls.',
      duelist: 'Scan lines collapse to the centre and the screen glitches out.',
      freq: 'rare',
      tire: 'Rare; a satisfying "closing the door". Fine at every level.',
    },
    both(c) {
      const y = innerHeight / 2
      if (c.W) {
        c.slash(-40, y - 60, innerWidth * 0.55, y, { w: 70, colour: c.ink, alpha: 0.7, life: c.lf(380, 700) })
        c.slash(innerWidth + 40, y + 60, innerWidth * 0.45, y, { w: 70, colour: c.ink, alpha: 0.7, life: c.lf(380, 700) })
        c.fall(c.n(8), { y0: -10 })
      } else {
        for (let i = 0; i < 6; i++) c.scanline(innerWidth / 2, y + (i - 3) * 60, innerWidth, { delay: i * 35, life: 260 })
        c.glitch(innerWidth / 2, y, innerWidth, innerHeight * 0.6, { n: 14 })
      }
      c.bits(c.x, c.y, { n: 8, speed: [0.2, 0.4] })
      c.boost({ ring: 1, ringGrow: 60, flash: 3, speed: 2, speedR: 150 })
    },
  })

  // ====================================================================== workflow steps
  R('step-reorder', {
    group: 'new',
    label: 'Workflow step reordered',
    at: '.step',
    notes: {
      trigger: 'A step is moved up or down in a Workflow.',
      wanderer: 'A brush arrow-swipe from the old slot to the new one and dust at the landing; the card slides over.',
      duelist: 'A blade jumps between the old and new slot, a hex ring lands; the card slides over.',
      freq: 'rare',
      tire: 'Reordering happens while editing a flow, in bursts. Keep it small and quick (the slide is doing most of the work).',
    },
    both(c) {
      const fr = c.opts.from && c.opts.from.getBoundingClientRect()
      const oy = fr ? fr.top + fr.height / 2 : c.y - 60
      const x = c.rect.left + 34
      c.slash(x, oy, x, c.y, { w: c.W ? 5 : 2.2, life: c.lf(300, 560), bend: c.W ? 0.15 : 0 })
      c.ring(x, c.y, { r: 6, grow: 34, delay: 140 })
      c.bits(x, c.y, { n: 6, delay: 140, cap: 460 })
      c.boost({ frame: 2, speed: 3, speedR: 70 })
    },
    dom(c) {
      const fr = c.opts.from && c.opts.from.getBoundingClientRect()
      if (fr && c.el) c.anim(c.el, [{ transform: `translateY(${fr.top - c.rect.top}px)`, zIndex: 3 }, { transform: 'none' }], 280, c.W ? 'steps(5,end)' : 'cubic-bezier(.2,.9,.2,1)')
    },
  })

  R('run-stop', {
    group: 'new',
    label: 'Run stopped',
    at: '.step',
    notes: {
      trigger: 'Pressing Stop while a Workflow run is in progress.',
      wanderer: 'A heavy horizontal ink stroke slams across the step and a 止 stamp lands.',
      duelist: 'Two red blades lock the step and a scan flicker freezes; STOP lettering.',
      freq: 'rare',
      tire: 'Rare, an emergency brake; loud is the right call.',
    },
    both(c) {
      const { left, right } = c.rect
      c.slash(left - 10, c.y, right + 10, c.y, { colour: c.danger, w: c.W ? 8 : 3, bend: 0, life: c.lf(260, 520) })
      if (c.D) c.slash(right + 10, c.y + 6, left - 10, c.y + 6, { colour: c.accent, w: 1.6, delay: 50 })
      c.bits(c.x, c.y, { n: 10, colour: c.danger, speed: [0.25, 0.5], size: c.W ? [8, 13] : [4, 8] })
      if (c.D) c.scanline(c.x, c.y, c.w, { life: 220 })
      c.letter(c.W ? '止!' : 'STOP', c.x, c.y, { size: Math.max(c.k.letter, 26) })
      if (c.el) c.shakeEl(c.el, 3)
      c.boost({ colour: c.danger, shake: 2, shakeK: 0.5, speed: 2, speedR: 120, impact: 3 })
    },
  })

  // ====================================================================== delete, undo, rename
  R('delete', {
    group: 'new',
    label: 'Delete',
    at: '.erow',
    notes: {
      trigger: 'Deleting an endpoint from the sidebar (the toast offers Undo).',
      wanderer: 'The row is torn: a red ink X, torn paper strokes and a cloud of dust.',
      duelist: 'The row shatters into red and cyan shards that fall, with a glitch flicker.',
      freq: 'often',
      tire: 'A destructive action deserves a clear signal, so I would keep this loud-ish. Because there is Undo, the effect must never delay the row leaving.',
    },
    both(c) {
      const { left, right, top, bottom } = c.rect
      if (c.W) {
        c.slash(left, top, right, bottom, { colour: c.danger, w: 4.5 })
        c.slash(right, top, left, bottom, { colour: c.danger, w: 4.5, delay: 60 })
        for (let i = 0; i < c.n(10); i++) c.puff(c.x + rnd(-c.w / 3, c.w / 3), c.y, c.deep, { life: 420, vy: rnd(0, 0.04) }, 620)
        for (let i = 0; i < c.n(6); i++) c.stroke(left + rnd(0, c.w), c.y, c.ink, 0.02, 0.08, { gravity: 0.0006, size: rnd(6, 10), life: 400 })
      } else {
        for (let i = 0; i < c.n(18); i++) c.shard(left + rnd(0, c.w), c.y, i % 3 ? c.danger : c.accent, 0.05, 0.3, { gravity: 0.0007, size: rnd(2, 6), life: 420 })
        c.glitch(c.x, c.y, c.w, c.h, { n: 8 })
      }
      c.boost({ colour: c.danger, ring: 2, splash: 2, speed: 3, speedR: 90, shake: 3, shakeK: 0.3 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'none', opacity: 1 }, { transform: 'translateX(-18px) scale(.96)', opacity: 0 }], 180)
    },
  })

  R('undo', {
    group: 'new',
    label: 'Undo',
    at: '.erow',
    notes: {
      trigger: 'Pressing Undo on the delete toast: the row comes back.',
      wanderer: 'Strokes and dust rewind inward onto the row and an ink swipe runs right to left.',
      duelist: 'Shards converge back into place and a reversed blade scans backwards.',
      freq: 'rare',
      tire: 'Rare and relieving; make it clearly the mirror of Delete. Fine at every level.',
    },
    both(c) {
      for (let i = 0; i < c.n(10); i++) c.converge(c.x, c.y, c.W ? c.dust : c.accent, 50, 300, c.W ? 'stroke' : 'shard')
      c.slash(c.rect.right + 20, c.y, c.rect.left - 10, c.y, { w: c.W ? 4 : 1.8, life: c.lf(280, 520) })
      c.frame(c.x, c.y, c.w, c.h, { grow: -14, delay: 200 })
      c.bits(c.x, c.y, { n: 4, delay: 300, m: 0 })
      c.boost({ ring: 2, ringGrow: -30, flash: 3 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, popFrames(0.8), 260)
    },
  })

  R('rename', {
    group: 'new',
    label: 'Rename',
    at: '.erow .ename',
    notes: {
      trigger: 'Committing a new name for an endpoint (Enter after the pencil).',
      wanderer: 'A brush underline is drawn under the name and the new text flips in.',
      duelist: 'A scan wipe crosses the name and a spark marks the commit.',
      freq: 'often',
      tire: 'Quick, small, and satisfying. Fine through Go crazy.',
    },
    both(c) {
      const y = c.rect.bottom + 1
      c.slash(c.rect.left - 4, y, c.rect.right + 8, y, { w: c.W ? 3 : 1.6 })
      if (c.D) c.scanline(c.x, c.y, c.w + 20, { life: 200 })
      c.bits(c.rect.right, c.y, { n: 4, cap: 420 })
      c.boost({ frame: 2, ring: 2, ringGrow: 24 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ opacity: 0.1, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'none' }], 240)
    },
  })

  // ====================================================================== empty and loading
  R('empty-appear', {
    group: 'new',
    label: 'Empty state appears',
    at: '#resp-empty',
    notes: {
      trigger: 'A panel becomes empty (response cleared, the last parameter row removed).',
      wanderer: 'An ink enso is drawn slowly and a little dust settles.',
      duelist: 'A faint radar ring ripples out with a scan line passing down the panel.',
      freq: 'often',
      tire: 'Mostly harmless because it is soft; but empty states appear a lot, so keep it a quiet ripple and never louder than Bold.',
    },
    both(c) {
      c.ring(c.x, c.y - 10, { r: 14, grow: 50, life: c.lf(520, 900), lw: c.W ? 3.5 : 2 })
      if (c.W) for (let i = 0; i < c.n(5); i++) c.puff(c.x + rnd(-40, 40), c.y - 30, c.dust, { vy: 0.03, vx: 0, gravity: 0, life: 520 }, 800)
      else c.scanline(c.x, c.rect.top + 6, c.w, { life: 240 })
      c.boost({ speed: 3, speedR: 80 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], 260)
    },
  })

  R('skeleton-in', {
    group: 'new',
    label: 'Loading skeleton',
    at: '#resp-panel',
    notes: {
      trigger: 'A request is sent and the response area shows grey skeleton lines.',
      wanderer: 'Quick ink hatch strokes are drawn across the panel while it waits.',
      duelist: 'A cyan scan line sweeps down the panel twice.',
      freq: 'often',
      tire: 'Fires on every single Send. Only the very soft version is acceptable; at Go crazy it would be there more than the response is.',
    },
    both(c) {
      const { left, right, top, bottom } = c.rect
      if (c.W) for (let i = 0; i < 5; i++) c.slash(left + 20, top + 40 + i * ((bottom - top - 60) / 4), right - 40 - rnd(0, 120), top + 36 + i * ((bottom - top - 60) / 4), { w: 2, alpha: 0.5, delay: i * 45, life: c.lf(240, 420) })
      else for (let i = 0; i < 2; i++) c.slash(left, top + 30, right, top + 36, { w: 1.4, delay: i * 220, life: 420 })
      c.boost({ frame: 2 })
    },
  })

  R('load-done', {
    group: 'new',
    label: 'Loading finished',
    at: '#resp-panel',
    notes: {
      trigger: 'The response replaces the skeleton.',
      wanderer: 'A broad pale ink wipe reveals the body top to bottom with a puff of dust.',
      duelist: 'A bright scan sweep reveals the body and sparks run along the edge.',
      freq: 'often',
      tire: 'Pairs with the skeleton and fires on every Send; the wipe is the part users will like, the particles they will not. Keep it to the wipe.',
    },
    both(c) {
      const { left, right, top, bottom } = c.rect
      c.slash(left + 20, top + 40, left + 40, bottom - 10, { w: c.W ? 30 : 4, alpha: c.W ? 0.25 : 0.7, life: c.lf(320, 620), bend: 0 })
      if (c.W) for (let i = 0; i < c.n(4); i++) c.puff(left + rnd(20, c.w - 20), top + 40, c.dust, { life: 360 }, 560)
      else for (let i = 0; i < c.n(5); i++) c.spark(right - 8, top + rnd(40, c.h - 20), c.trim, { vx: -0.1, vy: 0, life: 260 }, 420)
      c.boost({ frame: 2, speed: 3, speedR: 120 })
    },
    dom(c) {
      const b = document.getElementById('resp-body')
      if (b) c.anim(b, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 260)
    },
  })

  R('first-welcome', {
    group: 'new',
    label: 'First-time welcome',
    at: '#welcome-box',
    notes: {
      trigger: 'The welcome dialog opens for a first-time user (the Welcome button in the footer replays it).',
      wanderer: 'Rings of ink spread from the dialog while petals of dust drift down from the top.',
      duelist: 'A boot-up of scan lines runs top to bottom, hex rings pulse and data shards rain.',
      freq: 'rare',
      tire: 'Once per user, ever. Go all the way: Anime opening is the right home for this.',
    },
    both(c) {
      for (let i = 0; i < 3; i++) c.ring(c.x, c.y, { r: 10, grow: 120 + i * 80, delay: i * 90, life: c.lf(420, 800) })
      if (c.D) for (let i = 0; i < 8; i++) c.scanline(innerWidth / 2, 20 + i * (innerHeight / 8), innerWidth, { delay: i * 40, life: 240 })
      c.bits(c.x, c.y, { n: 14, speed: [0.3, 0.6] })
      c.fall(c.n(14))
      c.brackets(c.x, c.y, c.w, c.h, { grow: 70 })
      c.boost({ flash: 2, speed: 1, speedR: 220, text: c.W ? 'ようこそ!' : 'WELCOME', letter: 1, art: 1, title: ['ようこそ', 'WELCOME TO POSTBOY'] })
    },
    dom(c) {
      if (c.el) c.anim(c.el, popFrames(0.85), 320)
    },
  })

  // ====================================================================== quality combos (never on Send)
  // Owner, 2026-11-26: never reward or encourage sending more requests. Combos reward a run going well instead.
  R('step-combo', {
    group: 'new',
    label: 'Step combo (inside a run)',
    at: '#step-combo',
    notes: {
      trigger: 'Each Workflow step that passes in a row during ONE run adds to a ×N counter on the run header (resets every run).',
      wanderer: '×N is stamped in ink beside the step; from ×3 brush speed lines, from ×5 a big ink lettering shout and a ring.',
      duelist: '×N slams in with a HUD flash; from ×3 blade speed lines, from ×5 a glowing shout and a hex ring.',
      freq: 'often',
      tire: 'It rewards a run going well, not running more, so it should not push anyone to click more. It could still make a long red run feel worse by contrast. Small at ×1 and ×2; only long passing runs get loud. Has its own off switch.',
    },
    both(c) {
      const n = c.opts.n || 1
      const m = Math.min(3, 1 + n / 4)
      for (let i = 0; i < Math.round(5 * m); i++) {
        if (c.W) c.stroke(c.x, c.y, c.accent, 0.18, 0.38)
        else c.shard(c.x, c.y, c.accent, 0.2, 0.42)
      }
      c.ring(c.x, c.y, { r: 6, grow: 18 + n * 6 })
      const step = c.opts.step && c.opts.step.getBoundingClientRect()
      if (step) c.slash(step.left + 6, step.bottom - 2, step.right - 6, step.bottom - 2, { w: c.W ? 2.4 + n * 0.4 : 1.4 + n * 0.2, colour: c.accent })
      if (n >= 3) c.speed(c.x, c.y, { n: 6 + n * 2, r1: 60 + n * 14 })
      if (n >= 5) {
        c.letter(`×${n}!`, c.x, c.y, { size: Math.max(c.k.letter, 24 + n) })
        c.flash({ a0: 0.1 })
      }
      if (n >= 5) c.boost({ art: 1 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'scale(1.8) rotate(-8deg)', opacity: 0.3 }, { transform: 'scale(.94)', offset: 0.6, opacity: 1 }, { transform: 'none' }], 280)
    },
  })

  R('step-combo-break', {
    group: 'new',
    label: 'Step combo breaks',
    at: '#step-combo',
    notes: {
      trigger: 'The first failing step of a run ends that run’s step combo (only if it reached ×2).',
      wanderer: 'A jagged ink crack runs across the failing step and the counter drops with a little dust.',
      duelist: 'A zigzag red blade cracks the failing step, the counter falls apart into shards.',
      freq: 'rare',
      tire: 'It lands at the same moment as the step failing, so it explains rather than scolds. No screen shake at any level, on purpose: the failure is not the user’s fault.',
    },
    both(c) {
      const step = c.opts.step && c.opts.step.getBoundingClientRect()
      if (step) {
        const y = step.top + step.height / 2
        const pts = [[step.left + 4, y - 6], [step.left + step.width * 0.3, y + 8], [step.left + step.width * 0.5, y - 9], [step.left + step.width * 0.72, y + 7], [step.right - 4, y - 4]]
        for (let i = 0; i < pts.length - 1; i++) c.slash(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], { colour: c.danger, w: c.W ? 3.4 : 1.8, bend: 0, delay: i * 30 })
      }
      if (c.W) for (let i = 0; i < c.n(6); i++) c.puff(c.x, c.y, c.deep, { gravity: 0.0003 }, 560)
      else for (let i = 0; i < c.n(12); i++) c.shard(c.x, c.y, i % 2 ? c.danger : c.accent, 0.1, 0.3, { gravity: 0.0007, size: rnd(2, 5) })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'none', opacity: 1 }, { transform: 'rotate(10deg) translateY(16px)', opacity: 0 }], 360)
    },
  })

  R('streak-up', {
    group: 'new',
    label: 'Green streak grows',
    at: '#green-streak',
    notes: {
      trigger: 'A Workflow run passes fully right after another fully passing run (the badge on the Workflows header counts them).',
      wanderer: 'A small ink flare and a few dust flecks off the badge.',
      duelist: 'A thin hex ring and two gold sparks off the badge.',
      freq: 'rare',
      tire: 'Modest by design: no lettering, no screen effects at any level. It counts quality across runs; the risk is someone re-running a green suite just to grow it, which is why it is small and can be switched off.',
    },
    both(c) {
      c.ring(c.x, c.y, { r: 4, grow: 22 })
      for (let i = 0; i < c.n(4); i++) {
        if (c.W) c.stroke(c.x, c.y, c.accent, 0.1, 0.22, { size: rnd(4, 7) })
        else c.spark(c.x, c.y, c.trim, { life: 240 })
      }
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ transform: 'scale(1.2)' }, { transform: 'none' }], 240)
    },
  })

  R('streak-break', {
    group: 'new',
    label: 'Green streak ends',
    at: '#green-streak',
    notes: {
      trigger: 'A run fails while the green streak is 1 or more.',
      wanderer: 'No shame effect: the badge just fades out with one soft settling puff.',
      duelist: 'No shame effect: the badge dims out with one faint scan line.',
      freq: 'rare',
      tire: 'Deliberately quiet so a red run is not made worse. Should never tire anyone.',
    },
    both(c) {
      if (c.W) c.puff(c.x, c.y, c.dust, { vx: 0, vy: 0.01, gravity: 0, life: 420 }, 600)
      else c.scanline(c.x, c.y, c.w + 16, { life: 260 })
    },
    dom(c) {
      if (c.el) c.anim(c.el, [{ opacity: 1 }, { opacity: 0 }], 600, 'ease-out')
    },
  })
})()
