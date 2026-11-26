/*
 * Sakuga FX demo engine. THROWAWAY prototype, not app code.
 *
 * The first half (particles, two worlds, "on twos" vs smooth) is a faithful port of
 * frontend/src/lib/sakuga/{kinds,engine}.ts. The registry at the bottom (FX.register) holds every
 * effect in ONE place: name -> { group, notes, wanderer(c), duelist(c), dom(c) }. To port an effect
 * to the real app, move its entry into kinds.ts / playEffect(el, kind).
 *
 * Adapted from Sakuga VFX by finktheartist (MIT), like the shipped effects.
 */
(function () {
  'use strict'

  // ---------------------------------------------------------------- state & levels
  const LEVELS = {
    // current = exactly the shipped numbers.
    current: { n: 0, count: 1, size: 1, life: 1, speed: 1, amp: 4, letter: 20 },
    bold: { n: 1, count: 1.8, size: 1.4, life: 1.7, speed: 1.25, amp: 6, letter: 28 },
    crazy: { n: 2, count: 3, size: 1.9, life: 2.1, speed: 1.5, amp: 12, letter: 46 },
    // anime opening: crazy turned up again, plus title cards, freeze frames and full-frame art on rare big moments.
    anime: { n: 3, count: 3.6, size: 2.3, life: 2.4, speed: 1.7, amp: 16, letter: 64 },
  }
  const state = { level: 'current', enabled: true, ignoreReduced: false, forceNew: false, onPlay: null, onBlocked: null, timeScale: 1,
    sound: { on: false, vol: 0.25, off: {} }, // off[name]: true = muted, false = on, undefined = the default
    tune: { enabled: {}, strength: {} } }
  const MAX_PARTICLES = 520
  const WANDERER_HOLD = 40
  const DUELIST_HOLD = 0
  const REG = {}
  const lastPlayed = {}
  let lastImpact = 0

  const reducedQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null
  function reduced() {
    return !!(reducedQuery && reducedQuery.matches) && !state.ignoreReduced
  }

  function currentWorld() {
    return document.documentElement.classList.contains('dark') ? 'duelist' : 'wanderer'
  }
  function tok(name, fallback) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback
  }
  function rnd(a, b) {
    return a + Math.random() * (b - a)
  }
  function pick(list) {
    return list[Math.floor(Math.random() * list.length)]
  }

  // ---------------------------------------------------------------- canvas + loop
  let canvas = null
  let ctx2 = null
  let particles = []
  let frameId
  let lastFrame

  function ensureCanvas() {
    if (canvas && canvas.isConnected) return
    canvas = document.createElement('canvas')
    canvas.id = 'fx-canvas'
    canvas.setAttribute('aria-hidden', 'true')
    document.body.appendChild(canvas)
    ctx2 = canvas.getContext('2d')
  }
  function resize() {
    ensureCanvas()
    const dpr = window.devicePixelRatio || 1
    const w = Math.round(window.innerWidth * dpr)
    const h = Math.round(window.innerHeight * dpr)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    ctx2.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  function requestFrame() {
    if (frameId === undefined) frameId = requestAnimationFrame(tick)
  }
  function tick(now) {
    frameId = undefined
    const dt = (lastFrame === undefined ? 16 : Math.min(now - lastFrame, 50)) * state.timeScale
    lastFrame = now
    for (const p of particles) p.age += dt
    particles = particles.filter((p) => p.age < p.life)
    draw()
    if (particles.length > 0) requestFrame()
    else lastFrame = undefined
  }
  function place(p) {
    const age = Math.max(0, p.age)
    const t = p.hold > 0 ? Math.floor(age / p.hold) * p.hold : age
    // drag (bold and up only) makes a burst fly out fast and settle, instead of gliding at a constant speed
    const d = p.drag ? (1 - Math.exp(-p.drag * t)) / p.drag : t
    return {
      x: p.x0 + p.vx * d,
      y: p.y0 + p.vy * d + 0.5 * p.gravity * t * t,
      t,
      progress: Math.min(1, t / p.life),
    }
  }
  const easeOut = (u) => 1 - (1 - u) * (1 - u)
  const easeIn = (u) => u * u

  function alphaOf(p, t) {
    const prog = Math.min(1, t / p.life)
    let a
    if (p.shape === 'puff') a = 0.5 * (1 - prog)
    else if (p.shape === 'scan') a = 0.35 * (1 - prog)
    else if (p.shape === 'text') {
      const fadeStart = p.life - 120
      a = t <= fadeStart ? 0.9 : 0.9 * (1 - (t - fadeStart) / 120)
    } else if (p.shape === 'flash') a = p.a0 * Math.pow(1 - prog, 1.5)
    else if (p.shape === 'slash') a = prog < 0.55 ? 0.95 : 0.95 * (1 - (prog - 0.55) / 0.45)
    else a = 0.9 * (1 - prog)
    return a * p.alpha
  }

  function drawText(g, p, x, y, t) {
    if (!p.text) return
    const scale = p.size / 20
    const pop = (1.3 - 0.3 * Math.min(1, t / 80)) * scale
    g.font = '700 20px system-ui, "Hiragino Sans", "Yu Gothic", "Noto Sans JP", sans-serif'
    g.textAlign = 'center'
    g.save()
    if (p.jitter) {
      const sd = Math.floor(t / 40)
      x += Math.sin(sd * 91.7) * p.jitter
      y += Math.cos(sd * 53.3) * p.jitter
    }
    g.translate(x, y)
    g.rotate(p.angle)
    g.scale(pop, pop)
    g.translate(-x, -y)
    if (p.outline) {
      g.strokeStyle = p.outline
      g.lineWidth = 3
      g.strokeText(p.text, x, y)
    } else if (p.glow) {
      g.shadowBlur = 8
      g.shadowColor = p.glow
    }
    g.fillStyle = p.colour
    g.fillText(p.text, x, y)
    g.restore()
  }

  function draw() {
    if (!ctx2) return
    const g = ctx2
    g.save()
    g.clearRect(0, 0, window.innerWidth, window.innerHeight)
    for (const p of particles) {
      if (p.age < 0) continue
      const { x, y, t, progress } = place(p)
      const { colour, size, shape } = p
      const heading = Math.atan2(p.vy, p.vx)
      const cos = Math.cos(p.angle)
      const sin = Math.sin(p.angle)
      g.globalAlpha = Math.max(0, alphaOf(p, t))
      g.shadowBlur = 0
      g.setLineDash([])
      switch (shape) {
        case 'puff':
          g.fillStyle = colour
          g.beginPath()
          g.arc(x, y, Math.max(0.5, size + p.growth * progress), 0, Math.PI * 2)
          g.fill()
          break
        case 'stroke':
          g.strokeStyle = colour
          g.lineWidth = p.lw || 2.5
          g.lineCap = 'round'
          g.beginPath()
          g.moveTo(x - Math.cos(heading) * size * 0.5, y - Math.sin(heading) * size * 0.5)
          g.lineTo(x + Math.cos(heading) * size * 0.5, y + Math.sin(heading) * size * 0.5)
          g.stroke()
          break
        case 'shard':
          g.fillStyle = colour
          g.shadowBlur = 6
          g.shadowColor = colour
          g.beginPath()
          g.moveTo(x + cos * size, y + sin * size)
          g.lineTo(x - cos * size * 0.5 - sin * size * 0.5, y - sin * size * 0.5 + cos * size * 0.5)
          g.lineTo(x - cos * size * 0.5 + sin * size * 0.5, y - sin * size * 0.5 - cos * size * 0.5)
          g.closePath()
          g.fill()
          break
        case 'spark':
          g.fillStyle = colour
          g.strokeStyle = colour
          g.shadowBlur = 6
          g.shadowColor = colour
          g.lineWidth = 1
          g.lineCap = 'round'
          g.beginPath()
          g.moveTo(x - Math.cos(heading) * size * 4, y - Math.sin(heading) * size * 4)
          g.lineTo(x, y)
          g.stroke()
          g.beginPath()
          g.arc(x, y, size, 0, Math.PI * 2)
          g.fill()
          break
        case 'scan':
          if (Math.floor(t / 32) % 2 === 0) {
            g.fillStyle = colour
            g.fillRect(x - size / 2, y, size, p.lw || 1)
          }
          break
        case 'text':
          drawText(g, p, x, y, t)
          break
        case 'ring': {
          const r = Math.max(0.5, size + p.grow * easeOut(progress))
          g.strokeStyle = colour
          g.lineWidth = Math.max(0.6, (p.lw || 2.5) * (1 - progress))
          g.lineCap = 'round'
          if (p.glow) {
            g.shadowBlur = 10
            g.shadowColor = colour
            if (p.round) {
              g.beginPath()
              g.arc(x, y, r, 0, Math.PI * 2)
            } else {
              // Duelist: a hexagon that turns as it grows (HUD ring)
              g.beginPath()
              for (let i = 0; i <= 6; i++) {
                const a = (i * Math.PI) / 3 + p.angle * 3 + progress * 0.8
                if (i === 0) g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
                else g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r)
              }
            }
          } else {
            // Wanderer: an ink enso, an open brush circle whose gap drifts round
            const start = p.angle * 8 + progress * 0.6
            g.lineWidth = Math.max(0.8, (p.lw || 2.5) * 1.15 * (1 - progress * 0.7))
            g.beginPath()
            g.ellipse(x, y, r, r * 0.93, p.angle, start, start + Math.PI * 1.78)
          }
          g.stroke()
          break
        }
        case 'frame': {
          const pad = p.grow * easeOut(progress)
          const w = p.w + pad * 2
          const h = p.h + pad * 2
          g.strokeStyle = colour
          g.lineWidth = Math.max(0.8, (p.lw || 2) * (1 - progress * 0.5))
          if (p.glow) {
            // Duelist: chamfered HUD frame, corners cut like the primary button
            g.shadowBlur = 10
            g.shadowColor = colour
            const k = Math.min(7, w / 4, h / 4)
            g.beginPath()
            g.moveTo(x - w / 2 + k, y - h / 2)
            g.lineTo(x + w / 2, y - h / 2)
            g.lineTo(x + w / 2, y + h / 2 - k)
            g.lineTo(x + w / 2 - k, y + h / 2)
            g.lineTo(x - w / 2, y + h / 2)
            g.lineTo(x - w / 2, y - h / 2 + k)
            g.closePath()
            g.stroke()
          } else {
            // Wanderer: four hand-drawn strokes that overshoot their corners and re-wobble each drawn step
            const rr = (n) => {
              const v = Math.sin((Math.floor(t / 40) + 1) * 12.9898 + n * 78.233 + p.seed * 43.1) * 43758.5453
              return (v - Math.floor(v) - 0.5) * 3
            }
            const e = 4
            g.lineCap = 'round'
            g.beginPath()
            g.moveTo(x - w / 2 - e, y - h / 2 + rr(1)); g.lineTo(x + w / 2 + e * 0.5, y - h / 2 + rr(2))
            g.moveTo(x + w / 2 + rr(3), y - h / 2 - e); g.lineTo(x + w / 2 + rr(4), y + h / 2 + e * 0.5)
            g.moveTo(x + w / 2 + e, y + h / 2 + rr(5)); g.lineTo(x - w / 2 - e * 0.5, y + h / 2 + rr(6))
            g.moveTo(x - w / 2 + rr(7), y + h / 2 + e); g.lineTo(x - w / 2 + rr(8), y - h / 2 - e * 0.5)
            g.stroke()
          }
          break
        }
        case 'brackets': {
          const pad = (1 - easeOut(progress)) * p.grow + 2
          const hw = p.w / 2 + pad
          const hh = p.h / 2 + pad
          const arm = Math.min(10, hw, hh)
          g.strokeStyle = colour
          g.lineWidth = p.lw || 2
          g.lineCap = 'square'
          if (p.glow) {
            g.shadowBlur = 8
            g.shadowColor = colour
          }
          g.beginPath()
          for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
            g.moveTo(x + sx * hw, y + sy * (hh - arm))
            g.lineTo(x + sx * hw, y + sy * hh)
            g.lineTo(x + sx * (hw - arm), y + sy * hh)
          }
          g.stroke()
          break
        }
        case 'slash': {
          const head = easeOut(Math.min(1, t / (p.life * 0.55)))
          const tail = easeIn(Math.max(0, (t - p.life * 0.3) / (p.life * 0.7)))
          const dx0 = p.x1 - p.x0
          const dy0 = p.y1 - p.y0
          const L = Math.hypot(dx0, dy0) || 1
          const nx0 = -dy0 / L
          const ny0 = dx0 / L
          const bend = (p.bend || 0) * L
          const at = (sv) => ({ x: p.x0 + dx0 * sv + nx0 * bend * Math.sin(Math.PI * sv), y: p.y0 + dy0 * sv + ny0 * bend * Math.sin(Math.PI * sv) })
          const N = 10
          const left = []
          const right = []
          for (let i = 0; i <= N; i++) {
            const sv = tail + ((head - tail) * i) / N
            const q = at(sv)
            const q2 = at(Math.min(1, sv + 0.01))
            const tx = q2.x - q.x
            const ty = q2.y - q.y
            const tl = Math.hypot(tx, ty) || 1
            // brush: fat start, thin flick at the end. HUD blade: symmetric lens.
            const taper = p.glow ? Math.sin((Math.PI * i) / N) : Math.sin(Math.PI * (0.12 + (0.88 * i) / N)) * (1.05 - (0.55 * i) / N)
            const w = p.size * Math.max(0, taper)
            left.push([q.x - (ty / tl) * w, q.y + (tx / tl) * w])
            right.push([q.x + (ty / tl) * w, q.y - (tx / tl) * w])
          }
          g.fillStyle = colour
          if (p.glow) {
            g.shadowBlur = 12
            g.shadowColor = colour
          }
          g.beginPath()
          left.forEach((pt, i) => (i ? g.lineTo(pt[0], pt[1]) : g.moveTo(pt[0], pt[1])))
          for (let i = right.length - 1; i >= 0; i--) g.lineTo(right[i][0], right[i][1])
          g.closePath()
          g.fill()
          if (p.glow && p.size >= 1.2) {
            // bright white core along the blade
            g.shadowBlur = 0
            g.globalAlpha *= 0.8
            g.strokeStyle = '#ffffff'
            g.lineWidth = 1
            g.beginPath()
            const a = at(tail)
            const b = at(head)
            g.moveTo(a.x, a.y)
            g.lineTo(b.x, b.y)
            g.stroke()
          }
          break
        }
        case 'speedline': {
          const inner = p.r0 + (p.r1 - p.r0) * 0.45 * progress
          const outer = p.r0 + (p.r1 - p.r0) * easeOut(progress)
          g.strokeStyle = colour
          g.fillStyle = colour
          g.lineCap = 'round'
          if (p.wedge) {
            // Wanderer: manga speed line, a thin ink wedge that fattens outward
            const hw = (p.lw || 2) * 1.6
            g.beginPath()
            g.moveTo(x + cos * inner, y + sin * inner)
            g.lineTo(x + cos * outer - sin * hw, y + sin * outer + cos * hw)
            g.lineTo(x + cos * outer + sin * hw, y + sin * outer - cos * hw)
            g.closePath()
            g.fill()
          } else {
            g.lineWidth = p.lw || 1.5
            g.beginPath()
            g.moveTo(x + cos * inner, y + sin * inner)
            g.lineTo(x + cos * outer, y + sin * outer)
            g.stroke()
          }
          break
        }
        case 'flash':
          g.fillStyle = colour
          if (p.w > 0) g.fillRect(x - p.w / 2, y - p.h / 2, p.w, p.h)
          else g.fillRect(0, 0, window.innerWidth, window.innerHeight)
          break
        case 'bar':
          if (Math.floor(t / 24) % 2 === 0) {
            g.fillStyle = colour
            g.fillRect(x, y, p.w, p.h)
          }
          break
      }
    }
    g.restore()
  }

  // ---------------------------------------------------------------- DOM-side helpers
  function mockEl() {
    return document.getElementById('mock')
  }
  function animate(el, frames, ms, world, easing) {
    if (!el || !el.animate) return null
    try {
      return el.animate(frames, { duration: ms, easing: easing || (world === 'wanderer' ? 'steps(5, end)' : 'cubic-bezier(.2,.8,.2,1)') })
    } catch (e) {
      return null
    }
  }
  // The shipped sideways card shake (index.css card-shake): same keyframe percentages, 400 ms.
  function cardShake(el, amp) {
    const a = (amp || 4) / 4
    animate(
      el,
      [
        { transform: 'translateX(0)' },
        { transform: `translateX(${-1 * a}px)`, offset: 0.1 },
        { transform: `translateX(${2 * a}px)`, offset: 0.2 },
        { transform: `translateX(${-4 * a}px)`, offset: 0.3 },
        { transform: `translateX(${4 * a}px)`, offset: 0.4 },
        { transform: `translateX(${-4 * a}px)`, offset: 0.5 },
        { transform: `translateX(${4 * a}px)`, offset: 0.6 },
        { transform: `translateX(${-4 * a}px)`, offset: 0.7 },
        { transform: `translateX(${2 * a}px)`, offset: 0.8 },
        { transform: `translateX(${-1 * a}px)`, offset: 0.9 },
        { transform: 'translateX(0)' },
      ],
      400,
      'wanderer',
      'cubic-bezier(0.36,0.07,0.19,0.97)',
    )
  }
  function shakeScreen(amp, ms, world) {
    const el = mockEl()
    if (!el) return
    const frames = []
    const steps = world === 'wanderer' ? 8 : 14
    for (let i = 0; i <= steps; i++) {
      const decay = 1 - i / steps
      const s = i % 2 === 0 ? 1 : -1
      frames.push({
        transform: i === steps ? 'translate(0,0)' : `translate(${(s * amp * decay).toFixed(1)}px, ${(-s * amp * decay * 0.4).toFixed(1)}px)`,
        easing: world === 'wanderer' ? 'step-end' : 'ease-out',
      })
    }
    animate(el, frames, ms, world, 'linear')
  }
  function impactFrame(world) {
    const now = performance.now()
    if (now - lastImpact < 1200) return
    lastImpact = now
    const el = mockEl()
    if (!el) return
    if (world === 'wanderer') {
      // The classic negative impact frame: two held frames, ink on paper flips to paper on ink.
      animate(
        el,
        [
          { filter: 'invert(1) contrast(1.4)', offset: 0 },
          { filter: 'invert(1) contrast(1.4)', offset: 0.3 },
          { filter: 'none', offset: 0.31 },
          { filter: 'none', offset: 0.55 },
          { filter: 'invert(1) contrast(1.2)', offset: 0.56 },
          { filter: 'invert(1) contrast(1.2)', offset: 0.8 },
          { filter: 'none', offset: 0.81 },
          { filter: 'none', offset: 1 },
        ],
        170,
        world,
        'linear',
      )
    } else {
      animate(
        el,
        [{ filter: 'brightness(2.4) saturate(0.3)' }, { filter: 'brightness(1.3) hue-rotate(20deg)' }, { filter: 'none' }],
        200,
        world,
        'linear',
      )
    }
  }
  function chromatic(ms) {
    const el = mockEl()
    if (!el) return
    const f = (a, b) => `drop-shadow(${a}px 0 0 rgba(255,0,90,.75)) drop-shadow(${b}px 0 0 rgba(0,229,255,.75))`
    animate(
      el,
      [{ filter: f(5, -5) }, { filter: f(-4, 4) }, { filter: f(6, -3) }, { filter: f(-2, 2) }, { filter: 'none' }],
      ms,
      'duelist',
      'steps(5, jump-none)',
    )
  }

  // ---------------------------------------------------------------- anime opening: title card + freeze frame
  let lastTitle = 0
  function titleCard(world, main, sub) {
    const now = performance.now()
    if (now - lastTitle < 1500) return
    lastTitle = now
    const el = document.createElement('div')
    el.className = 'title-card ' + world
    el.setAttribute('aria-hidden', 'true')
    el.innerHTML = `<div class="tc-band"><span class="tc-main">${main}</span><span class="tc-sub">${sub || ''}</span></div>`
    document.body.appendChild(el)
    const band = el.firstChild
    const w = world === 'wanderer'
    el.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 1100, easing: 'linear' })
    band.animate(
      w
        ? [{ transform: 'translateX(-105%) rotate(-2deg)' }, { transform: 'translateX(0) rotate(-2deg)', offset: 0.18 }, { transform: 'translateX(0) rotate(-2deg)', offset: 0.82 }, { transform: 'translateX(105%) rotate(-2deg)' }]
        : [{ transform: 'scaleY(0.02)', filter: 'brightness(3)' }, { transform: 'scaleY(1)', filter: 'none', offset: 0.16 }, { transform: 'scaleY(1)', offset: 0.84 }, { transform: 'scaleY(0.02)', filter: 'brightness(3)' }],
      { duration: 1100, easing: w ? 'steps(7, end)' : 'cubic-bezier(.2,.8,.2,1)' },
    )
    const main$ = el.querySelector('.tc-main')
    if (main$) main$.animate(
      w ? [{ transform: 'scale(1.5)', opacity: 0 }, { transform: 'scale(1)', opacity: 1, offset: 0.25 }, { transform: 'scale(1.04)', offset: 1 }]
        : [{ letterSpacing: '0.6em', opacity: 0 }, { letterSpacing: '0.12em', opacity: 1, offset: 0.3 }, { letterSpacing: '0.18em' }],
      { duration: 1100, easing: w ? 'steps(5, end)' : 'ease-out' },
    )
    setTimeout(() => el.remove(), 1150)
  }
  // Slow motion plus letterbox bars and a desaturated mock: the "hold the pose" frame of an anime hit.
  let freezing = false
  function freezeFrame(world, ms) {
    if (freezing) return
    freezing = true
    state.timeScale = 0.05
    const bars = document.createElement('div')
    bars.className = 'letterbox'
    bars.innerHTML = '<i></i><i></i>'
    document.body.appendChild(bars)
    bars.animate([{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 }, { opacity: 0 }], { duration: ms, easing: 'linear' })
    const m = mockEl()
    if (m) animate(m, [{ filter: 'grayscale(.85) contrast(1.35)' }, { filter: 'grayscale(.85) contrast(1.35)', offset: 0.85 }, { filter: 'none' }], ms, world, 'linear')
    setTimeout(() => {
      state.timeScale = 1
      bars.remove()
      freezing = false
    }, ms)
  }

  // ---------------------------------------------------------------- effect context
  function palette(world) {
    if (world === 'wanderer') {
      return {
        accent: tok('--primary', '#C2410C'),
        danger: tok('--destructive', '#B91C1C'),
        ink: tok('--foreground', '#1C140D'),
        dust: tok('--w-line', '#C98A4A'),
        deep: tok('--w-dune-near', '#A85F33'),
        bg: tok('--background', '#fff'),
        trim: tok('--w-line', '#C98A4A'),
        flashCol: '#FFF6E6',
      }
    }
    return {
      accent: tok('--primary', '#63E6FF'),
      danger: tok('--destructive', '#F87171'),
      ink: tok('--d-text', '#EAF6FF'),
      dust: tok('--d-gold', '#E8C468'),
      deep: tok('--d-line', '#2B3E66'),
      bg: tok('--background', '#000'),
      trim: tok('--d-gold', '#E8C468'),
      flashCol: '#CFF6FF',
    }
  }

  function makeContext(def, target, opts, lvlName, world) {
    const base = LEVELS[lvlName]
    const sPct = state.tune.strength[def.name]
    const st = sPct == null ? 1 : sPct
    // the Tune panel's strength slider scales how many, how big, how long and how hard
    const k = st === 1 ? base : { ...base, count: base.count * st, size: base.size * (0.6 + 0.4 * st), life: base.life * (0.7 + 0.3 * st), amp: base.amp * st, letter: base.letter * (0.6 + 0.4 * st) }
    const hold = world === 'wanderer' ? WANDERER_HOLD : DUELIST_HOLD
    const pal = palette(world)
    let rect
    if (target && target.getBoundingClientRect) rect = target.getBoundingClientRect()
    else if (target && typeof target.x === 'number') rect = { left: target.x, top: target.y, right: target.x, bottom: target.y, width: 0, height: 0 }
    else rect = { left: innerWidth / 2, top: innerHeight / 2, right: innerWidth / 2, bottom: innerHeight / 2, width: 0, height: 0 }
    const c = {
      world,
      W: world === 'wanderer',
      D: world === 'duelist',
      lvl: k.n,
      strength: st,
      k,
      hold,
      opts: opts || {},
      el: target && target.getBoundingClientRect ? target : null,
      rect,
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
      w: rect.width,
      h: rect.height,
      ...pal,
      out: [],
      rnd,
      pick,
    }

    // ----- raw + scaled particle makers (scaling is the identity at level "current")
    c.raw = (shape, x, y, colour, over) => {
      const p = Object.assign(
        { x0: x, y0: y, vx: 0, vy: 0, gravity: 0, age: 0, life: 300, size: 3, angle: 0, colour, shape, hold, alpha: 1, growth: 7, delay: 0, seed: Math.random() * 10, drag: 0 },
        over,
      )
      if (p.delay) p.age = -p.delay
      c.out.push(p)
      return p
    }
    c.n = (v) => Math.max(1, Math.round(v * k.count))
    c.sz = (v) => v * k.size
    c.lf = (v, cap) => Math.min(v * k.life, cap || Infinity)
    c.heading = (smin, smax) => {
      const a = rnd(0, Math.PI * 2)
      const s = rnd(smin, smax) * k.speed
      return { vx: Math.cos(a) * s, vy: Math.sin(a) * s, angle: a }
    }
    c.puff = (x, y, colour, extra = {}, cap) => {
      const base = Object.assign({ ...c.heading(0.05, 0.12), gravity: -0.0002, life: 380 }, extra)
      base.life = c.lf(base.life, cap)
      base.size = c.sz(extra.size || 3)
      base.growth = 7 * k.size
      return c.raw('puff', x, y, colour, base)
    }
    c.stroke = (x, y, colour, smin, smax, extra = {}, cap) => {
      const base = Object.assign({ ...c.heading(smin, smax), size: rnd(6, 10) }, extra)
      base.size = c.sz(base.size)
      base.life = c.lf(extra.life || 300, cap)
      if (k.n >= 1 && extra.vx === undefined) { base.drag = 0.0035; base.vx *= 1.6; base.vy *= 1.6 }
      return c.raw('stroke', x, y, colour, base)
    }
    c.shard = (x, y, colour, smin, smax, extra = {}, cap) => {
      const base = Object.assign({ ...c.heading(smin, smax), size: rnd(3, 6) }, extra)
      base.size = c.sz(base.size)
      base.life = c.lf(extra.life || 300, cap)
      if (k.n >= 1 && extra.vx === undefined) { base.drag = 0.0035; base.vx *= 1.6; base.vy *= 1.6 }
      return c.raw('shard', x, y, colour, base)
    }
    c.spark = (x, y, colour, extra = {}, cap) => {
      const base = Object.assign({ ...c.heading(0.1, 0.3), life: 260, size: rnd(1.5, 2.5) }, extra)
      base.size = c.sz(base.size)
      base.life = c.lf(base.life, cap)
      if (k.n >= 1 && extra.vx === undefined) { base.drag = 0.003; base.vx *= 1.5; base.vy *= 1.5 }
      return c.raw('spark', x, y, colour, base)
    }
    c.scanline = (x, y, width, extra = {}) =>
      c.raw('scan', x, y, c.accent, Object.assign({ life: 160, size: width }, extra, { life: c.lf(extra.life || 160) }))
    c.converge = (x, y, colour, radius, life, shape, extra = {}) => {
      const r = radius * k.size
      const l = c.lf(life)
      const a = rnd(0, Math.PI * 2)
      return c.raw(shape, x + Math.cos(a) * r, y + Math.sin(a) * r, colour, {
        vx: (-Math.cos(a) * r) / l,
        vy: (-Math.sin(a) * r) / l,
        angle: a + Math.PI,
        life: l,
        size: c.sz(rnd(4, 7)),
        ...extra,
      })
    }

    // ----- shape primitives that adapt to the world
    c.ring = (x, y, o = {}) =>
      c.raw('ring', x, y, o.colour || c.accent, {
        size: o.r != null ? o.r : 6,
        grow: (o.grow != null ? o.grow : 30) * (o.noScale ? 1 : k.size),
        life: o.life || c.lf(320, 700),
        lw: o.lw || (c.W ? 3 : 2),
        glow: c.D,
        round: !!o.round,
        angle: rnd(-0.2, 0.2),
        delay: o.delay || 0,
      })
    c.frame = (x, y, w, h, o = {}) =>
      c.raw('frame', x, y, o.colour || c.accent, {
        w,
        h,
        grow: (o.grow != null ? o.grow : 10) * (o.noScale ? 1 : Math.sqrt(k.size)),
        life: o.life || c.lf(300, 600),
        lw: o.lw || 2,
        glow: c.D,
        angle: rnd(-0.012, 0.012),
        delay: o.delay || 0,
      })
    c.brackets = (x, y, w, h, o = {}) =>
      c.raw('brackets', x, y, o.colour || c.accent, {
        w,
        h,
        grow: (o.grow != null ? o.grow : 18) * Math.sqrt(k.size),
        life: o.life || c.lf(300, 600),
        lw: o.lw || 2,
        glow: c.D,
        delay: o.delay || 0,
      })
    c.slash = (x0, y0, x1, y1, o = {}) =>
      c.raw('slash', x0, y0, o.colour || (c.W ? c.ink : c.accent), {
        x1,
        y1,
        size: (o.w != null ? o.w : c.W ? 3.2 : 1.8) * Math.sqrt(k.size),
        life: o.life || c.lf(260, 560),
        glow: c.D,
        bend: o.bend != null ? o.bend : c.W ? rnd(-0.1, 0.1) : 0,
        delay: o.delay || 0,
        alpha: o.alpha || 1,
      })
    c.speed = (x, y, o = {}) => {
      const n = o.n || 14
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rnd(-0.12, 0.12)
        c.raw('speedline', x, y, o.colour || (c.W ? c.ink : c.accent), {
          angle: a,
          r0: o.r0 || 18 + rnd(0, 14),
          r1: (o.r1 || 120) * rnd(0.7, 1.25),
          life: o.life || c.lf(220, 520),
          lw: c.W ? rnd(1.5, 3) : rnd(1, 1.8),
          wedge: c.W,
          alpha: o.alpha || 0.8,
          delay: o.delay || 0,
        })
      }
    }
    c.flash = (o = {}) =>
      c.raw('flash', o.x != null ? o.x : 0, o.y != null ? o.y : 0, o.colour || c.flashCol, {
        a0: o.a0 != null ? o.a0 : c.W ? 0.35 : 0.22,
        w: o.w || 0,
        h: o.h || 0,
        life: o.life || 150,
        delay: o.delay || 0,
      })
    c.glitch = (x, y, w, h, o = {}) => {
      const n = o.n || 14
      for (let i = 0; i < n; i++) {
        const bw = rnd(w * 0.15, w * 0.8)
        c.raw('bar', x - w / 2 + rnd(0, w - bw), y - h / 2 + rnd(0, h), pick(['#ff2d6f', '#00e5ff', c.accent]), {
          w: bw,
          h: rnd(1.5, 5),
          life: rnd(120, 340) * (c.lvl >= 2 ? 1.4 : 1),
          delay: rnd(0, 180),
          alpha: 0.7,
        })
      }
    }
    // Hand-drawn static for Wanderer: scribbled ink fragments.
    c.scribble = (x, y, w, h, o = {}) => {
      const n = o.n || 16
      for (let i = 0; i < n; i++) {
        c.raw('stroke', x - w / 2 + rnd(0, w), y - h / 2 + rnd(0, h), c.ink, {
          vx: rnd(-0.01, 0.01),
          vy: rnd(-0.01, 0.01),
          angle: rnd(-0.3, 0.3),
          size: rnd(8, 26),
          lw: rnd(1.5, 3),
          life: rnd(160, 380),
          delay: rnd(0, 160),
          alpha: 0.85,
        })
      }
    }
    c.letter = (text, x, y, o = {}) => {
      const size = o.size || k.letter
      const scale = size / 20
      const above = y - 30 * scale
      const left = Math.min(Math.max(x + 8, 72 * scale), window.innerWidth - 72 * scale)
      c.raw('text', left, above < 28 * scale ? y + 48 * scale : above, c.ink, {
        life: o.life || c.lf(380, 760),
        size,
        text,
        angle: c.W ? (o.angle != null ? o.angle : -0.14) : 0,
        outline: c.W ? c.bg : undefined,
        glow: c.D ? c.accent : undefined,
        delay: o.delay || 0,
      })
    }

    // ----- composed bursts reused by many effects
    c.bits = (x, y, o = {}) => {
      const col = o.colour || c.accent
      const n = o.n || 8
      const m = o.m != null ? o.m : Math.round(n * (c.W ? 0.8 : 0.55))
      const [s0, s1] = o.speed || [0.2, 0.4]
      const cap = o.cap
      for (let i = 0; i < c.n(n); i++) {
        if (c.W) c.stroke(x, y, col, s0, s1, { size: o.size ? rnd(o.size[0], o.size[1]) : rnd(6, 10), gravity: o.gravity || 0, life: o.life || 300, delay: o.delay || 0 }, cap)
        else c.shard(x, y, col, s0, s1, { size: o.size ? rnd(o.size[0], o.size[1]) : rnd(3, 6), gravity: o.gravity || 0, life: o.life || 300, delay: o.delay || 0 }, cap)
      }
      if (m > 0) {
        for (let i = 0; i < c.n(m); i++) {
          if (c.W) c.puff(x, y, o.dust || c.dust, { delay: o.delay || 0, life: o.life ? o.life + 80 : 380 }, cap)
          else c.spark(x, y, c.trim, { delay: o.delay || 0 }, cap)
        }
      }
    }
    // Everything the bold and crazy levels add on top of an effect (all gated by minimum level).
    c.boost = (o) => {
      const x = o.x != null ? o.x : c.x
      const y = o.y != null ? o.y : c.y
      const w = o.w != null ? o.w : c.w
      const h = o.h != null ? o.h : c.h
      const col = o.colour || c.accent
      const at = (key) => o[key] != null && c.lvl >= o[key]
      if (at('ring')) c.ring(x, y, { colour: col, r: 8, grow: o.ringGrow || 34 })
      if (at('frame') && w > 0) c.frame(x, y, w, h, { colour: col, grow: 9 })
      if (at('brackets') && w > 0) c.brackets(x, y, w, h, { colour: col })
      if (at('speed')) c.speed(x, y, { n: c.lvl >= 2 ? 16 : 10, r1: o.speedR || 110, colour: o.speedColour })
      if (at('flash')) c.flash({ a0: c.lvl >= 2 ? undefined : (c.W ? 0.2 : 0.12), colour: o.flashColour })
      if (at('splash')) c.splash(x, y, col)
      if (at('chroma') && c.D) chromatic(240)
      if (at('impact')) impactFrame(c.world)
      if (at('shake')) shakeScreen(c.k.amp * (o.shakeK || 1), 380, c.world)
      if (at('letter') && o.text) c.letter(o.text, x, y)
      // Anime opening only: the rare big moments get full-frame art, a title card and a freeze frame.
      if (c.lvl >= 3) {
        if (o.art) c.art(x, y, col)
        if (o.sweep) c.sweeps(col)
        if (o.title) c.title(o.title[0], o.title[1])
        if (o.freeze) c.freeze(o.freeze)
      }
    }
    // Full-frame impact art: huge diagonal brush bands (Wanderer) or HUD blades with glitch bars (Duelist).
    c.art = (x, y, col) => {
      const Wd = innerWidth
      const Ht = innerHeight
      if (c.W) {
        for (let i = 0; i < 3; i++) c.slash(-60, Ht * (0.05 + i * 0.3), Wd + 60, Ht * (0.55 + i * 0.3), { w: 46 - i * 8, colour: c.ink, delay: i * 55, life: 560, alpha: 0.88, bend: 0.06 })
        c.speed(x, y, { n: 32, r0: 70, r1: 1300, life: 640, alpha: 0.9 })
      } else {
        for (let i = 0; i < 3; i++) c.slash(Wd + 60, Ht * (0.05 + i * 0.3), -60, Ht * (0.6 + i * 0.28), { w: 9 - i * 2, colour: i === 1 ? c.trim : col, delay: i * 55, life: 560 })
        c.ring(x, y, { colour: col, r: 20, grow: 700, life: 700 })
        c.glitch(Wd / 2, Ht / 2, Wd, Ht, { n: 18 })
        c.speed(x, y, { n: 24, r0: 90, r1: 1300, life: 620, alpha: 0.7 })
      }
      c.flash({ a0: c.W ? 0.45 : 0.3, life: 220 })
    }
    // Long sweeps across the whole frame.
    c.sweeps = (col) => {
      for (let i = 0; i < 6; i++) c.slash(-40, innerHeight * (0.1 + i * 0.16), innerWidth + 40, innerHeight * (0.1 + i * 0.16) - 40, { w: c.W ? 12 : 3.2, colour: c.W ? (i % 2 ? c.ink : col) : col, delay: i * 45, life: 700, alpha: 0.75 })
    }
    c.title = (main, sub) => titleCard(world, main, sub)
    c.freeze = (ms) => freezeFrame(world, ms)
    // Things that fall: petals and dust (Wanderer), data shards (Duelist). Used for celebrations.
    c.fall = (n, o = {}) => {
      for (let i = 0; i < n; i++) {
        const x = rnd(0, innerWidth)
        if (c.W) c.raw('puff', x, o.y0 != null ? o.y0 : -10, i % 3 ? c.dust : c.accent, { vx: rnd(-0.03, 0.05), vy: rnd(0.08, 0.2), gravity: 0.00005, size: rnd(2, 4), growth: 1, life: rnd(900, 1500), delay: rnd(0, 500), alpha: 1.6 })
        else c.raw('shard', x, o.y0 != null ? o.y0 : -10, i % 3 ? c.accent : c.trim, { vx: 0, vy: rnd(0.12, 0.3), angle: Math.PI / 2, size: rnd(3, 6), life: rnd(800, 1300), delay: rnd(0, 500) })
      }
    }
    // Wanderer: ink splashes. Duelist: a shard star plus a big ring.
    c.splash = (x, y, col) => {
      if (c.W) {
        for (let i = 0; i < 8; i++) c.puff(x, y, c.ink, { ...c.heading(0.1, 0.28), gravity: 0.00015, life: 420, size: rnd(5, 11) }, 640)
        for (let i = 0; i < 6; i++) c.stroke(x, y, c.ink, 0.35, 0.6, { size: rnd(14, 26), lw: 3.5, life: 280 }, 520)
      } else {
        for (let i = 0; i < 10; i++) c.shard(x, y, col, 0.4, 0.8, { size: rnd(5, 9), life: 300 }, 620)
        c.ring(x, y, { colour: c.trim, r: 10, grow: 80 })
      }
    }

    // ----- DOM helpers
    c.shakeScreen = (amp, ms) => shakeScreen(amp || k.amp, ms || 380, world)
    c.shakeEl = (el, amp) => el && cardShake(el, amp)
    c.anim = (el, frames, ms, easing) => animate(el, frames, ms, world, easing)
    c.impact = () => impactFrame(world)
    c.chroma = (ms) => chromatic(ms || 240)
    return c
  }

  // ---------------------------------------------------------------- public API
  function register(name, def) {
    def.name = name
    if (def.both) {
      def.wanderer = def.wanderer || def.both
      def.duelist = def.duelist || def.both
    }
    REG[name] = def
  }

  /**
   * Fires one effect. target: an element, or {x, y}. opts: effect specific (from, to, status, ...).
   * opts.force plays a NEW effect even at level "Current" (used by the Replay panel, at Bold strength).
   */
  function play(name, target, opts) {
    opts = opts || {}
    const def = REG[name]
    if (!def) return false
    if (!state.enabled) return false
    let lvl = state.level
    let note = ''
    if (def.group === 'new' && lvl === 'current') {
      if (!opts.force && !state.forceNew) return false
      lvl = 'bold'
      note = ' (new effect, shown at Bold strength)'
    }
    // Sound first, and never throttled: it starts on every action, before any visual rate limit below.
    playSound(name, lvl, opts)
    if (state.tune.enabled[name] === false && !opts.force) return false
    if (state.tune.strength[name] === 0 && !opts.force) return false
    if (reduced()) {
      if (state.onBlocked) state.onBlocked()
      return false
    }
    const now = performance.now()
    if (!opts.force && def.minGap && now - (lastPlayed[name] || 0) < def.minGap) return false
    lastPlayed[name] = now
    resize()
    const world = currentWorld()
    const c = makeContext(def, target, opts, lvl, world)
    try {
      const fn = def[world]
      if (fn) fn(c)
      if (def.dom) def.dom(c)
    } catch (err) {
      console.error('effect failed', name, err)
    }
    for (const p of c.out) {
      if (particles.length >= MAX_PARTICLES) break
      particles.push(p)
    }
    if (particles.length > 0) requestFrame()
    if (state.onPlay) state.onPlay(def, lvl, note)
    return true
  }

  function playSound(name, lvl, opts) {
    const S = window.SakugaSound
    if (!state.sound.on || !S || state.sound.off[name] === true) return
    if (state.sound.off[name] === undefined && !S.DEFAULT_ON.has(name)) return
    const lvlGain = [0.8, 1, 1.1, 1.2][LEVELS[lvl].n]
    const n = opts.n || 1
    // typing keeps its round-two loudness at every level (the owner liked it as it is)
    const gain = name === 'type-key' || name === 'search-key' || name === 'tree-hover' ? 1 : name === 'step-combo' ? Math.min(1.5, 0.8 + n * 0.12) : lvlGain
    S.play(name, currentWorld(), gain, opts)
  }

  function caretPoint(input) {
    const r = input.getBoundingClientRect()
    const cs = getComputedStyle(input)
    const g = document.createElement('canvas').getContext('2d')
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
    const idx = input.selectionStart == null ? input.value.length : input.selectionStart
    const width = g.measureText(input.value.slice(0, idx)).width
    const x = Math.min(r.right - 6, Math.max(r.left + 6, r.left + parseFloat(cs.paddingLeft) + width - input.scrollLeft))
    return { x, y: r.top + r.height / 2 }
  }

  function stopAll() {
    particles = []
    if (ctx2) ctx2.clearRect(0, 0, innerWidth, innerHeight)
  }

  window.addEventListener('resize', () => canvas && resize())

  window.FX = {
    LEVELS,
    state,
    REG,
    register,
    play,
    caretPoint,
    stopAll,
    names: () => Object.keys(REG),
    reduced: () => !!(reducedQuery && reducedQuery.matches),
    particleCount: () => particles.length,
    currentWorld,
    cardShake,
    shakeScreen,
    pick,
    rnd,
    sound: () => window.SakugaSound,
  }
})()
