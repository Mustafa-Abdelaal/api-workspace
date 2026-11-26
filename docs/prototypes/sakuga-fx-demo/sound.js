/*
 * Postboy Sakuga FX demo: synthesized hit sounds (WebAudio only, no files, no network).
 *
 * Round three rules (owner, 2026-11-26):
 * - Every sound starts the instant its action happens. There is no throttle, cooldown or "still playing" guard.
 *   Instead each effect id has ONE voice (a "choke"): a new start fades the old voice out in 6 ms (no click)
 *   and stops it, then the new one starts at once. Hovering across 20 rows gives 20 fresh sounds.
 * - No steady pitched beeps outside typing: everything else is filtered noise (clicks, thocks, paper and brush
 *   swishes in Wanderer; dry HUD clicks, glassy ticks and digital zips in Duelist).
 * - Typing keeps the round-two tick the owner liked, unchanged (8 ms triangle 800 Hz / square 1600 Hz).
 * window.__soundStarts counts every voice actually started (for the retrigger test).
 */
;(function () {
  'use strict'
  window.__soundStarts = 0
  const CHOKE_S = 0.006

  let ctx = null
  let master = null
  let noiseBuf = null
  let volume = 0.25
  const voices = {}

  function ensure() {
    if (ctx) return true
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)()
    } catch (e) {
      return false
    }
    master = ctx.createGain()
    master.gain.value = volume * 0.5
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -20
    comp.ratio.value = 8
    comp.attack.value = 0.002
    comp.release.value = 0.15
    master.connect(comp)
    comp.connect(ctx.destination)
    const len = ctx.sampleRate
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate)
    const d = noiseBuf.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    return true
  }

  // ---------------------------------------------------------------- the choke
  function choke(key, t) {
    const old = voices[key]
    if (!old) return
    const g = old.out.gain
    try {
      g.cancelScheduledValues(t)
      g.setValueAtTime(g.value, t)
      g.linearRampToValueAtTime(0, t + CHOKE_S)
    } catch (e) { /* already disconnected */ }
    for (const s of old.srcs) {
      try { s.stop(t + CHOKE_S + 0.002) } catch (e) { /* already stopped: the gain ramp has silenced it */ }
    }
    setTimeout(() => { try { old.out.disconnect() } catch (e) { /* gone */ } }, 60)
    delete voices[key]
  }
  function newVoice(key, gain) {
    const out = ctx.createGain()
    out.gain.value = gain
    out.connect(master)
    const v = { out, srcs: [] }
    voices[key] = v
    return v
  }

  // ---------------------------------------------------------------- building blocks
  function env(param, t, attack, peak, dur) {
    param.setValueAtTime(0.0001, t)
    param.linearRampToValueAtTime(Math.max(0.0002, peak), t + attack)
    param.exponentialRampToValueAtTime(0.0001, t + dur)
  }
  // noise through a chain of filters: [{type, f, q, f1}] (f1 = sweep target over dur)
  function noise(v, t, dur, filters, peak, attack = 0.002) {
    const src = ctx.createBufferSource()
    src.buffer = noiseBuf
    let node = src
    for (const f of filters) {
      const b = ctx.createBiquadFilter()
      b.type = f.type
      b.frequency.setValueAtTime(f.f, t)
      if (f.f1) b.frequency.exponentialRampToValueAtTime(f.f1, t + dur)
      if (f.q != null) b.Q.value = f.q
      node.connect(b)
      node = b
    }
    const g = ctx.createGain()
    env(g.gain, t, attack, peak, dur)
    node.connect(g)
    g.connect(v.out)
    src.start(t, Math.random() * 0.8)
    src.stop(t + dur + 0.03)
    v.srcs.push(src)
  }
  // the typing tick, kept exactly as in round two (the owner liked it)
  function typeTick(v, t, W) {
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = W ? 'triangle' : 'square'
    o.frequency.value = W ? 800 : 1600
    o.connect(g)
    g.connect(v.out)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.04, t + 0.005)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.008)
    o.start(t)
    o.stop(t + 0.06)
    v.srcs.push(o)
  }

  // ---------------------------------------------------------------- recipes (W = Wanderer, else Duelist)
  const RECIPES = {
    type(v, t, W) { typeTick(v, t, W) },
    // paper tap / dry HUD click (hover, focus, tick): 6-14 ms
    tap(v, t, W) {
      if (W) noise(v, t, 0.014, [{ type: 'bandpass', f: 2600, q: 0.9 }], 0.16)
      else {
        noise(v, t, 0.006, [{ type: 'highpass', f: 6000 }], 0.12)
        noise(v, t, 0.03, [{ type: 'bandpass', f: 7200, q: 14 }], 0.05) // glassy tail
      }
    },
    // brush / paper swish (W) or a short digital zip (D): tabs, folders, menus, rows
    swish(v, t, W) {
      if (W) noise(v, t, 0.11, [{ type: 'bandpass', f: 900, f1: 2800, q: 1.3 }], 0.18, 0.03)
      else {
        noise(v, t, 0.065, [{ type: 'bandpass', f: 2400, f1: 9000, q: 5 }], 0.14, 0.004)
        noise(v, t, 0.004, [{ type: 'highpass', f: 7000 }], 0.07)
      }
    },
    // woody thock (W) or a dry HUD thunk (D): presses, saves, removals
    thock(v, t, W) {
      if (W) {
        noise(v, t, 0.04, [{ type: 'lowpass', f: 900 }, { type: 'bandpass', f: 260, q: 1.5 }], 0.5)
        noise(v, t, 0.012, [{ type: 'bandpass', f: 1800, q: 1 }], 0.12)
      } else {
        noise(v, t, 0.022, [{ type: 'bandpass', f: 1400, q: 3 }], 0.28)
        noise(v, t, 0.005, [{ type: 'highpass', f: 8000 }], 0.1)
      }
    },
    // success hit: a thock with a bright tail (brush flick / glass tick)
    hit(v, t, W) {
      RECIPES.thock(v, t, W)
      if (W) noise(v, t + 0.012, 0.09, [{ type: 'bandpass', f: 1800, f1: 4200, q: 1.6 }], 0.12, 0.01)
      else noise(v, t + 0.01, 0.07, [{ type: 'bandpass', f: 5200, f1: 9500, q: 9 }], 0.1, 0.003)
    },
    // failure crack: crackle of tearing paper (W) or a gated glitch (D)
    crack(v, t, W) {
      noise(v, t, 0.06, [{ type: 'lowpass', f: 400 }], 0.45)
      for (let i = 0; i < 5; i++) {
        const at = t + i * 0.016 + Math.random() * 0.008
        if (W) noise(v, at, 0.012, [{ type: 'bandpass', f: 2000 + Math.random() * 2500, q: 1.2 }], 0.18)
        else noise(v, at, 0.01, [{ type: 'bandpass', f: 1500 + Math.random() * 6000, q: 2 }, { type: 'highpass', f: 900 }], 0.2)
      }
    },
    // whoosh for openings and big transitions (~250 ms)
    whoosh(v, t, W) {
      if (W) noise(v, t, 0.28, [{ type: 'lowpass', f: 400, f1: 3600, q: 0.7 }], 0.22, 0.08)
      else {
        noise(v, t, 0.22, [{ type: 'bandpass', f: 700, f1: 7500, q: 4 }], 0.18, 0.05)
        noise(v, t + 0.18, 0.006, [{ type: 'highpass', f: 7000 }], 0.08)
      }
    },
    // big landing: low thump + whoosh tail + shimmer (run pass, import done)
    impact(v, t, W) {
      noise(v, t, 0.18, [{ type: 'lowpass', f: 180 }], 0.8, 0.003)
      noise(v, t, 0.3, [{ type: 'bandpass', f: 3000, f1: 600, q: 1 }], 0.16, 0.01)
      for (let i = 0; i < 4; i++) {
        const at = t + 0.06 + i * 0.05
        if (W) noise(v, at, 0.06, [{ type: 'bandpass', f: 2200 + i * 500, f1: 4500, q: 2 }], 0.09, 0.01)
        else noise(v, at, 0.04, [{ type: 'bandpass', f: 6500 + i * 600, q: 16 }], 0.07)
      }
    },
    // heavy failure landing: thump + crack
    impactFail(v, t, W) {
      noise(v, t, 0.22, [{ type: 'lowpass', f: 140 }], 0.9, 0.003)
      RECIPES.crack(v, t + 0.01, W)
    },
    // rising charge then a landing (power-up, first welcome)
    power(v, t, W) {
      noise(v, t, 0.42, [{ type: 'bandpass', f: 250, f1: 6500, q: W ? 1.5 : 5 }], 0.2, 0.35)
      RECIPES.impact(v, t + 0.4, W)
    },
    // theme switch: a full whoosh with shimmer
    theme(v, t, W) {
      RECIPES.whoosh(v, t, W)
      for (let i = 0; i < 3; i++) noise(v, t + 0.2 + i * 0.05, 0.05, [{ type: 'bandpass', f: W ? 3200 : 7000, q: W ? 2 : 14 }], 0.07)
    },
    // soft settling (streak break: deliberately no shame sound)
    settle(v, t, W) {
      noise(v, t, 0.2, [{ type: 'lowpass', f: 1200, f1: 300 }], 0.08, 0.04)
    },
    // a heavy stamp (file dropped)
    stamp(v, t, W) {
      noise(v, t, 0.09, [{ type: 'lowpass', f: 300 }], 0.8, 0.002)
      RECIPES.thock(v, t, W)
    },
  }

  // ---------------------------------------------------------------- effect -> recipe
  const MAP = {
    'type-key': 'type', 'search-key': 'type', 'type-enter': 'thock',
    // tree hover uses the round-two haptic tick again (owner, 2026-11-26: "bring back the heptic sounds")
    'tree-hover': 'type', 'focus-ignite': 'tap', 'search-move': 'tap', tick: 'tap', untick: 'tap', 'send-hover': 'tap',
    'endpoint-select': 'tap', 'copy-pop': 'tap', 'row-pickup': 'tap', toast: 'tap', 'var-resolve': 'tap', 'readiness-change': 'tap',
    'token-refresh': 'tap', rename: 'tap', 'load-done': 'tap',
    'tab-switch': 'swish', 'tab-open': 'swish', 'subtab-switch': 'swish', 'folder-toggle': 'swish', 'method-change': 'swish',
    'menu-toggle': 'swish', 'dialog-close': 'swish', 'row-add': 'swish', 'step-reorder': 'swish', undo: 'swish', 'empty-appear': 'settle',
    'tab-close': 'thock', 'send-press': 'thock', save: 'thock', 'row-remove': 'thock', 'row-drop': 'thock', 'scroll-bump': 'thock',
    'send-ok': 'hit', 'search-choose': 'hit', 'run-charge': 'hit', 'step-combo': 'hit', 'streak-up': 'hit',
    'send-fail': 'crack', 'response-glitch': 'crack', 'var-missing': 'crack', 'sync-conflict': 'crack', 'run-stop': 'crack', delete: 'crack', 'step-combo-break': 'crack',
    'search-open': 'whoosh', 'dialog-open': 'whoosh', 'run-start': 'whoosh', 'env-switch': 'whoosh', 'sync-push': 'whoosh', 'sign-in': 'whoosh', 'sign-out': 'whoosh',
    'run-pass': 'impact', 'import-done': 'impact', 'run-fail': 'impactFail', 'fx-power-up': 'power', 'first-welcome': 'power',
    theme: 'theme', 'streak-break': 'settle', 'file-drop': 'stamp',
    'response-slam': (o) => ((o && o.status) >= 500 ? 'impactFail' : (o && o.status) >= 400 ? 'crack' : 'hit'),
  }
  // Default on: typing, the tree hover tick, run results, theme, power-up, and the other rare result moments. Other constant hover/focus sounds: off.
  const DEFAULT_ON = new Set(['type-key', 'search-key', 'type-enter', 'tree-hover', 'run-pass', 'run-fail', 'theme', 'fx-power-up',
    'first-welcome', 'import-done', 'file-drop', 'var-missing', 'sync-conflict', 'sync-push', 'env-switch', 'run-stop',
    'response-glitch', 'sign-in', 'sign-out', 'streak-up', 'streak-break', 'step-combo', 'step-combo-break'])

  function recipeFor(name, opts) {
    const m = MAP[name]
    return typeof m === 'function' ? m(opts) : m || null
  }

  window.SakugaSound = {
    MAP,
    DEFAULT_ON,
    recipeFor,
    hasSound: (name) => !!MAP[name],
    setVolume(v) {
      volume = Math.max(0, Math.min(1, v))
      if (master) master.gain.value = volume * 0.5
    },
    /** Starts the sound for effect `name` NOW, choking any voice of the same effect still sounding. */
    play(name, world, gain = 1, opts) {
      const r = recipeFor(name, opts)
      if (!r || !ensure()) return false
      if (ctx.state === 'suspended') ctx.resume().catch(() => {})
      const t = ctx.currentTime
      choke(name, t)
      const v = newVoice(name, Math.max(0, Math.min(1.6, gain)))
      try {
        RECIPES[r](v, t + 0.001, world === 'wanderer')
      } catch (e) {
        return false
      }
      window.__soundStarts++
      const longest = r === 'power' ? 0.9 : r === 'impact' || r === 'impactFail' || r === 'theme' ? 0.5 : 0.35
      setTimeout(() => { if (voices[name] === v) { delete voices[name]; try { v.out.disconnect() } catch (e) { /* gone */ } } }, longest * 1000 + 100)
      return true
    },
    liveVoices: () => Object.keys(voices).length,
  }
})()
