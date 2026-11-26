/* Rounds two and three: environments, variables, Source Sync, import, account, welcome, quality combos (step combo
 * inside a run, green streak across runs), the sound switch and Sound panel, the Tune panel, the Notes summary, and the
 * extra Replay entries. Builds on window.App.api exported by app.js. */
;(function () {
  'use strict'
  const A = window.App.api
  const { $, $$, esc, icon, sleep, play, S } = A
  const KEY = 'sakuga-fx-demo-v3'
  try { localStorage.removeItem('sakuga-fx-demo-v2') } catch (e) { /* round two key (held mascot/combo prefs): gone */ }
  const store = {
    read() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') } catch (e) { return {} } },
    write(v) { try { localStorage.setItem(KEY, JSON.stringify(v)) } catch (e) { /* storage may be blocked on file:// */ } },
  }
  const saved = store.read()
  const prefs = { stepCombo: saved.stepCombo !== false, streak: saved.streak !== false, vol: typeof saved.vol === 'number' ? saved.vol : 25 }
  if (saved.tune) { FX.state.tune.enabled = saved.tune.enabled || {}; FX.state.tune.strength = saved.tune.strength || {} }
  if (saved.soundOff) FX.state.sound.off = saved.soundOff
  const persist = () => store.write({ tune: FX.state.tune, soundOff: FX.state.sound.off, stepCombo: prefs.stepCombo, streak: prefs.streak, vol: prefs.vol })
  const flag = (cls, on) => document.body.classList.toggle(cls, on)

  // ------------------------------------------------------------------ environments
  const ENVS = [
    { name: 'Local', colour: '#22c55e', dot: 'ok', base: 'http://localhost:8000/api' },
    { name: 'Staging', colour: '#3b82f6', dot: 'ok', base: 'https://staging.petstore.dev/v2' },
    { name: 'Production', colour: '#ef4444', dot: 'bad', base: 'https://api.petstore.dev/v2', prod: true },
  ]
  let envOpen = false
  function setEnv(name, silent) {
    const e = ENVS.find((x) => x.name === name)
    $('#env-name').textContent = e.name
    $('#env-dot').className = 'dot ' + e.dot
    A.VARS[0][1] = e.base
    if (!silent) play('env-switch', $('#env-btn'), { colour: e.colour, name: e.name, prod: !!e.prod })
  }
  function toggleEnv(force) {
    const open = force != null ? force : !envOpen
    if (open === envOpen) return
    envOpen = open
    const menu = $('#env-menu')
    $('#env-btn').setAttribute('aria-expanded', String(open))
    if (open) {
      menu.innerHTML = ENVS.map((e) => `<button class="menu-item" data-env="${e.name}"><i class="dot ${e.dot}"></i> ${e.name}</button>`).join('')
      menu.hidden = false
      play('menu-toggle', $('#env-btn'), { open: true, menu })
    } else {
      play('menu-toggle', $('#env-btn'), { open: false, menu })
      menu.hidden = true
    }
  }
  $('#env-btn').addEventListener('click', () => toggleEnv())
  $('#env-menu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-env]')
    if (!b) return
    toggleEnv(false)
    if (b.dataset.env !== $('#env-name').textContent) setEnv(b.dataset.env)
  })
  document.addEventListener('pointerdown', (e) => { if (envOpen && !e.target.closest('#env-menu') && !e.target.closest('#env-btn')) toggleEnv(false) })

  // ------------------------------------------------------------------ variables in the URL
  const KNOWN = new Set(['baseUrl', 'token', 'apiKey', 'tenantId'])
  const varsIn = (v) => Array.from(v.matchAll(/\{\{\s*([^}\s]+)\s*\}\}/g)).map((m) => m[1])
  const url = $('#url')
  let lastVal = url.value
  url.addEventListener('focus', () => { lastVal = url.value })
  url.addEventListener('input', () => {
    const before = new Set(varsIn(lastVal))
    const fresh = varsIn(url.value).filter((n) => !before.has(n))
    lastVal = url.value
    if (!fresh.length) return
    const pt = FX.caretPoint(url)
    const missing = fresh.find((n) => !KNOWN.has(n))
    if (missing) play('var-missing', pt, { input: url })
    else play('var-resolve', pt)
  })
  $('#var-chips').addEventListener('click', (e) => {
    const b = e.target.closest('[data-var]')
    if (!b) return
    url.focus()
    const pos = url.selectionStart == null ? url.value.length : url.selectionStart
    url.setRangeText(`{{${b.dataset.var}}}`, pos, pos, 'end')
    url.dispatchEvent(new Event('input', { bubbles: true }))
  })

  // ------------------------------------------------------------------ response empty state
  $('#clear-resp').addEventListener('click', () => {
    A.tab().resp = null
    A.renderResponse()
    play('empty-appear', $('#resp-empty'))
  })

  // ------------------------------------------------------------------ Source Sync
  const sync = { ready: 3, total: 8, n: 0 }
  function renderSync() {
    const c = S.conflicts.size
    $('#sync-text').textContent = c ? `Ready ${sync.ready}/${sync.total} · ${c} conflict${c > 1 ? 's' : ''}` : `Ready ${sync.ready}/${sync.total}`
    $('#sync-badge').classList.toggle('conflict', c > 0)
  }
  function setReady(delta) {
    const next = Math.max(0, Math.min(sync.total, sync.ready + delta))
    if (next === sync.ready) return
    const dir = next > sync.ready ? 'up' : 'down'
    sync.ready = next
    renderSync()
    play('readiness-change', $('#sync-badge'), { dir })
  }
  function syncPush() {
    sync.n++
    const names = ['Get toy', 'List shelters', 'Adopt pet', 'Vet visits']
    let f = A.TREE.find((x) => x.id === 'f-synced')
    if (!f) { f = { id: 'f-synced', name: 'Synced', open: true, items: [] }; A.TREE.push(f) }
    if (!f.open) f.open = true
    const ep = { id: 'sync' + sync.n, method: sync.n % 2 ? 'GET' : 'POST', name: 'Synced: ' + names[(sync.n - 1) % names.length], url: '{{baseUrl}}/synced/' + sync.n }
    f.items.push(ep)
    A.renderTree()
    const row = $(`.erow[data-e="${ep.id}"]`)
    $('#tree').scrollTop = $('#tree').scrollHeight
    play('sync-push', $('#sync-badge'), { rows: row ? [row] : [] })
    A.toast('info', 'Source Sync: 1 endpoint pushed')
    setTimeout(() => setReady(1), 700)
  }
  function syncConflict() {
    const rows = $$('.erow:not(.conflict)').filter((r) => r.offsetParent)
    if (!rows.length) return
    const row = FX.pick(rows)
    S.conflicts.add(row.dataset.e)
    A.renderTree()
    renderSync()
    play('sync-conflict', $(`.erow[data-e="${row.dataset.e}"]`))
    A.toast('error', 'Sync conflict on ' + (A.findEp(row.dataset.e) || {}).name)
  }
  $('#sync-push').addEventListener('click', syncPush)
  $('#sync-conflict').addEventListener('click', syncConflict)
  $('#sync-resolve').addEventListener('click', () => { S.conflicts.clear(); A.renderTree(); renderSync(); A.toast('success', 'Conflicts resolved') })
  $('#ready-up').addEventListener('click', () => setReady(1))
  $('#ready-down').addEventListener('click', () => setReady(-1))

  // ------------------------------------------------------------------ import
  let importing = false
  function openImport(silent) {
    $('#import').hidden = false
    $('#import-progress').hidden = true
    $('#import-result').hidden = true
    $('#dropzone').classList.remove('hot')
    importing = false
    if (!silent) play('dialog-open', $('#import-box'))
  }
  function closeImport(silent) {
    if ($('#import').hidden) return
    if (!silent) play('dialog-close', $('#import-box'))
    setTimeout(() => { $('#import').hidden = true }, silent ? 0 : 170)
  }
  async function doImport(name) {
    if (importing) return
    importing = true
    $('#dropzone').classList.remove('hot')
    $('#import-result').hidden = true
    play('file-drop', $('#dropzone'))
    const bar = $('#import-progress')
    bar.hidden = false
    const fill = $('i', bar)
    fill.style.width = '0%'
    fill.animate([{ width: '0%' }, { width: '100%' }], { duration: 1300, easing: 'ease-in-out', fill: 'forwards' })
    await sleep(1350)
    bar.hidden = true
    const res = $('#import-result')
    res.textContent = `Imported 14 endpoints in 3 folders from ${name}`
    res.hidden = false
    await A.raf()
    play('import-done', res)
    A.toast('success', 'Import finished')
    importing = false
  }
  $('#open-import').addEventListener('click', () => openImport())
  $('#import-x').addEventListener('click', () => closeImport())
  $('#import').addEventListener('pointerdown', (e) => { if (e.target.id === 'import') closeImport() })
  $('#import-sim').addEventListener('click', () => doImport('petstore-openapi.yaml'))
  $('#import-file').addEventListener('change', (e) => { const f = e.target.files && e.target.files[0]; if (f) doImport(f.name) })
  const dz = $('#dropzone')
  ;['dragenter', 'dragover'].forEach((t) => dz.addEventListener(t, (e) => { e.preventDefault(); dz.classList.add('hot') }))
  dz.addEventListener('dragleave', () => dz.classList.remove('hot'))
  dz.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; doImport(f ? f.name : 'collection.json') })

  // ------------------------------------------------------------------ account, token, welcome
  let firstSignIn = true
  function signOut() {
    A.toggleMenu(false, true)
    play('sign-out', $('#avatar'))
    setTimeout(() => { $('#login').hidden = false }, 460)
  }
  function signIn() {
    const first = firstSignIn
    firstSignIn = false
    play('sign-in', $('#login-card'), { first })
    setTimeout(() => { $('#login').hidden = true; $('#login-card').style.opacity = '' }, 380)
    if (first) setTimeout(openWelcome, 1300)
  }
  function refreshToken() {
    const chip = $('#token-chip')
    chip.lastChild.textContent = ' Refreshing…'
    play('token-refresh', chip)
    setTimeout(() => { chip.lastChild.textContent = ' Token OK' }, 700)
  }
  function openWelcome(silent) {
    $('#welcome').hidden = false
    if (!silent) play('first-welcome', $('#welcome-box'))
  }
  function closeWelcome() {
    if ($('#welcome').hidden) return
    $('#welcome').hidden = true
  }
  $('#signout-item').addEventListener('click', signOut)
  $('#login-go').addEventListener('click', signIn)
  $('#refresh-item').addEventListener('click', refreshToken)
  $('#open-welcome').addEventListener('click', () => openWelcome())
  $('#welcome-go').addEventListener('click', closeWelcome)
  $('#welcome').addEventListener('pointerdown', (e) => { if (e.target.id === 'welcome') closeWelcome() })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeImport(); closeWelcome() } })

  // ------------------------------------------------------------------ quality combos (never on Send)
  // Owner, 2026-11-26: never reward or encourage sending more requests. The step combo rewards ONE run going well;
  // the green streak counts fully passing runs in a row and simply fades when a run fails.
  const combo = { n: 0, hideTimer: 0 }
  let streak = 0
  const comboEl = () => $('#step-combo')
  const streakEl = () => $('#green-streak')
  function setCombo(n) { combo.n = n; $('#step-combo-n').textContent = '×' + n }
  window.RunFX = {
    runStart() {
      clearTimeout(combo.hideTimer)
      setCombo(0)
      comboEl().hidden = true
    },
    stepPass(stepEl) {
      setCombo(combo.n + 1)
      if (!prefs.stepCombo) return
      comboEl().hidden = false
      play('step-combo', comboEl(), { n: combo.n, step: stepEl })
    },
    stepFail(stepEl) {
      if (prefs.stepCombo && combo.n >= 2) play('step-combo-break', comboEl(), { step: stepEl, n: combo.n })
      setCombo(0)
      combo.hideTimer = setTimeout(() => { comboEl().hidden = true }, 380)
    },
    runEnd(result) {
      if (result === 'pass') {
        combo.hideTimer = setTimeout(() => { comboEl().hidden = true }, 2500)
        streak++
        $('#green-streak-n').textContent = streak
        if (!prefs.streak) return
        streakEl().hidden = false
        play('streak-up', streakEl(), { n: streak })
      } else if (result === 'fail') {
        if (streak >= 1 && prefs.streak && !streakEl().hidden) {
          play('streak-break', streakEl())
          setTimeout(() => { streakEl().hidden = true }, 600)
        } else streakEl().hidden = true
        streak = 0
      } else {
        // a stopped run neither grows nor breaks the streak
        combo.hideTimer = setTimeout(() => { comboEl().hidden = true }, 800)
      }
    },
  }

  // ------------------------------------------------------------------ sound switch (strip) and the Sound panel
  const snd = window.SakugaSound
  const soundOn = (name) => {
    const v = FX.state.sound.off[name]
    return v === true ? false : v === false ? true : snd.DEFAULT_ON.has(name)
  }
  function setMaster(on) {
    FX.state.sound.on = on
    $('#sound-on').checked = on
    const p = $('#snd-master')
    if (p) p.checked = on
  }
  function setVol(v) {
    prefs.vol = v
    snd.setVolume(v / 100)
    $('#sound-vol').value = v
    const p = $('#snd-vol')
    if (p) p.value = v
    persist()
  }
  setVol(prefs.vol)
  $('#sound-on').addEventListener('change', (e) => { setMaster(e.target.checked); if (e.target.checked) snd.play('tab-switch', FX.currentWorld(), 1) })
  $('#sound-vol').addEventListener('input', (e) => setVol(Number(e.target.value)))

  // ------------------------------------------------------------------ Tune it panel (effects + sounds)
  const FREQS = [['constant', 'Constant (many times a minute)'], ['often', 'Often (many times an hour)'], ['rare', 'Rare (a few times a day)']]
  let tuneMsg = ''
  function settingsJson() {
    const effects = {}
    const sounds = {}
    for (const d of Object.values(FX.REG)) {
      const st = FX.state.tune.strength[d.name]
      effects[d.name] = { group: d.group, frequency: d.notes.freq, enabled: FX.state.tune.enabled[d.name] !== false, strength: st == null ? 1 : st }
      if (snd.hasSound(d.name)) sounds[d.name] = { on: soundOn(d.name), recipe: typeof snd.MAP[d.name] === 'function' ? 'by status (hit / crack / impactFail)' : snd.MAP[d.name] }
    }
    return JSON.stringify({
      version: 2,
      app: 'postboy-sakuga',
      level: FX.state.level,
      stepCombo: prefs.stepCombo,
      greenStreak: prefs.streak,
      sound: { enabled: FX.state.sound.on, volume: prefs.vol / 100, retrigger: 'choke per effect: a new start fades the old voice out in 6 ms and starts at once', sounds },
      effects,
    }, null, 2)
  }
  function buildTune() {
    const host = $('#side-tune')
    const all = Object.values(FX.REG)
    const row = (d) => {
      const on = FX.state.tune.enabled[d.name] !== false
      const st = FX.state.tune.strength[d.name]
      const pct = Math.round((st == null ? 1 : st) * 100)
      return `<div class="tune-row${on ? '' : ' off'}" data-n="${d.name}"><input type="checkbox" class="t-on" ${on ? 'checked' : ''} aria-label="${esc(d.label)} on"><span>${esc(d.label)}</span><input type="range" class="t-st" min="0" max="150" step="5" value="${pct}" aria-label="${esc(d.label)} strength"><span class="pct">${pct}%</span></div>`
    }
    const srow = (d) => {
      const r = snd.MAP[d.name]
      return `<div class="snd-row" data-n="${d.name}"><input type="checkbox" class="s-on" ${soundOn(d.name) ? 'checked' : ''} aria-label="${esc(d.label)} sound on"><span>${esc(d.label)}</span><span class="rec">${typeof r === 'function' ? 'by status' : r}</span><button class="snd-play" aria-label="Play ${esc(d.label)} sound">Play</button></div>`
    }
    const withSound = all.filter((d) => snd.hasSound(d.name))
    host.innerHTML = `<p class="notes-intro">The spec for the real build. Strength scales particle count, size, duration and shake (0 turns the effect off, 100 is the level as played, 150 is more). Settings are remembered in this browser; the export includes the sound choices.</p>
      <div class="tune-top"><button class="tune-btn" id="tune-copy">Copy + download JSON</button><button class="tune-btn ghost" id="tune-dl">Download only</button><button class="tune-btn ghost" id="tune-reset">Reset all</button></div>
      <div class="tune-status" id="tune-status">${esc(tuneMsg)}</div>
      <div class="tune-toggles"><label><input type="checkbox" id="t-stepcombo" ${prefs.stepCombo ? 'checked' : ''}> Step combo inside a Workflow run (Bold and up)</label><label><input type="checkbox" id="t-streak" ${prefs.streak ? 'checked' : ''}> Green streak badge on Workflows (Bold and up)</label></div>
      <h3 class="tune-h">Sound</h3>
      <p class="notes-intro">Off overall by default. Every sound starts the instant its action happens; a repeat cuts the previous one short (6 ms fade) instead of waiting. Play auditions a sound even while the master switch is off. Sounds follow the level gate: at Current only the shipped nine can sound.</p>
      <div class="snd-master"><label><input type="checkbox" id="snd-master" ${FX.state.sound.on ? 'checked' : ''}> Sound on</label><span>Volume</span><input type="range" id="snd-vol" min="0" max="100" value="${prefs.vol}" aria-label="Master volume"></div>
      <div class="tune-top"><button class="tune-btn ghost" id="snd-all">All on</button><button class="tune-btn ghost" id="snd-none">All off</button><button class="tune-btn ghost" id="snd-default">Defaults</button></div>
      ${FREQS.map(([f, label]) => `<div class="rp-group">${label}: ${withSound.filter((d) => d.notes.freq === f).length} sounds</div>${withSound.filter((d) => d.notes.freq === f).map(srow).join('')}`).join('')}
      <h3 class="tune-h">Effects</h3>
      ${FREQS.map(([f, label]) => `<div class="rp-group">${label}: ${all.filter((d) => d.notes.freq === f).length}</div>${all.filter((d) => d.notes.freq === f).map(row).join('')}`).join('')}`
  }
  function setTuneMsg(m) { tuneMsg = m; const el = $('#tune-status'); if (el) el.textContent = m }
  $('#side-tune').addEventListener('input', (e) => {
    if (e.target.id === 'snd-vol') return setVol(Number(e.target.value))
    const r = e.target.closest('.tune-row')
    if (!r) return
    const n = r.dataset.n
    if (e.target.classList.contains('t-st')) {
      const v = Number(e.target.value) / 100
      FX.state.tune.strength[n] = v
      $('.pct', r).textContent = Math.round(v * 100) + '%'
    } else if (e.target.classList.contains('t-on')) {
      FX.state.tune.enabled[n] = e.target.checked
      r.classList.toggle('off', !e.target.checked)
    }
    persist()
  })
  $('#side-tune').addEventListener('change', (e) => {
    const t = e.target
    if (t.id === 't-stepcombo') { prefs.stepCombo = t.checked; flag('no-stepcombo', !prefs.stepCombo); persist() }
    else if (t.id === 't-streak') { prefs.streak = t.checked; flag('no-streak', !prefs.streak); persist() }
    else if (t.id === 'snd-master') setMaster(t.checked)
    else if (t.classList.contains('s-on')) {
      const n = t.closest('.snd-row').dataset.n
      FX.state.sound.off[n] = t.checked === snd.DEFAULT_ON.has(n) ? undefined : !t.checked
      if (FX.state.sound.off[n] === undefined) delete FX.state.sound.off[n]
      persist()
    }
  })
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement('textarea')
      ta.value = text
      document.body.appendChild(ta)
      ta.select()
      const ok = document.execCommand('copy')
      ta.remove()
      return ok
    } catch (e) { return false }
  }
  const STATUS_FOR = { 'response-slam': { status: 200 } }
  $('#side-tune').addEventListener('click', async (e) => {
    const t = e.target
    if (t.classList.contains('snd-play')) {
      const n = t.closest('.snd-row').dataset.n
      snd.play(n, FX.currentWorld(), 1, STATUS_FOR[n] || { n: 3 })
    } else if (t.id === 'snd-all' || t.id === 'snd-none' || t.id === 'snd-default') {
      const off = {}
      if (t.id !== 'snd-default') for (const n of Object.keys(snd.MAP)) off[n] = t.id === 'snd-none'
      FX.state.sound.off = off
      persist()
      buildTune()
    } else if (t.id === 'tune-copy' || t.id === 'tune-dl') {
      const copied = t.id === 'tune-copy' ? await copyText(settingsJson()) : null
      try {
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([settingsJson()], { type: 'application/json' }))
        a.download = 'postboy-sakuga-settings.json'
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTuneMsg(copied === true ? 'Copied to the clipboard and downloaded postboy-sakuga-settings.json' : copied === false ? 'Downloaded postboy-sakuga-settings.json (the browser blocked the clipboard)' : 'Downloaded postboy-sakuga-settings.json')
      } catch (err) { setTuneMsg('Download failed in this browser.') }
    } else if (t.id === 'tune-reset') {
      FX.state.tune.enabled = {}
      FX.state.tune.strength = {}
      FX.state.sound.off = {}
      prefs.stepCombo = true
      prefs.streak = true
      flag('no-stepcombo', false)
      flag('no-streak', false)
      persist()
      buildTune()
      setTuneMsg('All effects back to 100% and on; sounds back to their defaults.')
    }
  })
  flag('no-stepcombo', !prefs.stepCombo)
  flag('no-streak', !prefs.streak)
  window.SoundPanel = { settingsJson, soundOn }

  // ------------------------------------------------------------------ Notes summary
  A.notesHeader = () => {
    const all = Object.values(FX.REG)
    const by = (f) => all.filter((d) => d.notes.freq === f).length
    const sounds = all.filter((d) => snd.hasSound(d.name))
    const sOn = sounds.filter((d) => snd.DEFAULT_ON.has(d.name)).length
    return `<div class="sum-box"><h4>${all.length} effects: ${by('constant')} constant, ${by('often')} often, ${by('rare')} rare</h4>
      <p>Constant means many times a minute, often many times an hour, rare a few times a day. Loudness should go down as frequency goes up. ${sounds.length} effects have a sound; ${sOn} are on by default (typing, the tree hover haptic tick, run results, theme, power-up and the other rare result moments); the other constant hover and focus sounds are off. Sound as a whole is off by default.</p>
      <h4>Round three changes</h4>
      <ul><li>Mascot removed.</li><li>No combo on Send any more (never reward sending more requests). Combos moved to quality: a <b>step combo</b> inside one Workflow run and a <b>green streak</b> badge for fully passing runs in a row, both switchable in Tune it.</li><li>Sounds retrigger instantly (choke, no throttle) and every non-typing sound was redesigned as noise clicks, thocks, swishes and zips with no pitched beep. They must be judged by ear.</li></ul>
      <h4>Top 5 to keep always-on</h4>
      <ol><li><b>Run passed / Run failed</b>: rare, and the result the user waited for.</li><li><b>Response arrives (slam)</b> and <b>Network error static</b>: weight and colour carry real information.</li><li><b>Missing variable warning</b>: prevents sending an empty value.</li><li><b>Environment switch</b>: the red Production flash is a safety feature.</li><li><b>Delete and Undo</b>: a destructive action and its way back should be unmistakable.</li></ol>
      <h4>Top 5 to keep behind a switch</h4>
      <ol><li><b>Step combo and green streak</b>: they reward quality, not volume, but any counter can still create pressure.</li><li><b>Sound</b>: typing sounds and result sounds are the keepers; everything else opt-in per sound.</li><li><b>Tab switch, open and close</b>: constant-ish; Bold or lower.</li><li><b>Menus, dialogs, folders, copy confirm, Search everywhere</b>: fine small, annoying big.</li><li><b>Anime opening</b> (title cards, freeze frames, full-frame art): only for rare moments.</li></ol>
      <h4>What I would cut</h4>
      <ul><li><b>Typing per key, Search typing, Tree hover, Focus ignite, Search highlight slash</b> visuals above their shipped-size dot: constant, under the eyes, never informative (the typing <i>sound</i> is the exception the owner likes).</li><li><b>Loading skeleton particles</b> (keep the shimmer) and <b>Scroll bump</b>.</li><li><b>Token refreshed</b>: a background event the user did not cause.</li><li><b>Focus, highlight and tick sounds</b>: off by default, and I would not ship them on. (The tree hover haptic tick is the exception the owner asked back.)</li></ul></div>`
  }

  // ------------------------------------------------------------------ Replay groups, variants and real triggers
  const G = A.GROUPS
  G.push(
    ['New: environments and variables', ['env-switch', 'var-resolve', 'var-missing']],
    ['New: Source Sync', ['sync-push', 'sync-conflict', 'readiness-change']],
    ['New: import', ['file-drop', 'import-done']],
    ['New: account and welcome', ['sign-in', 'token-refresh', 'sign-out', 'first-welcome']],
    ['New: workflow steps', ['step-reorder', 'run-stop']],
    ['New: quality combos (Workflows)', ['step-combo', 'step-combo-break', 'streak-up', 'streak-break']],
    ['New: delete, undo, rename', ['delete', 'undo', 'rename']],
    ['New: loading and empty', ['skeleton-in', 'load-done', 'empty-appear']],
  )
  Object.assign(A.VARIANTS, {
    'env-switch': ENVS.map((e) => [e.name, { colour: e.colour, name: e.name, prod: !!e.prod }]),
    'readiness-change': [['up', { dir: 'up' }], ['down', { dir: 'down' }]],
    'step-combo': [['×1', { n: 1 }], ['×3', { n: 3 }], ['×5', { n: 5 }]],
  })
  const R = A.REPLAY
  const extras = (on) => flag('replay-extras', on)
  // show a badge just for the replay, then put it back the way it was
  // (the Replay factory runs twice, before and after prep, so the "was it hidden" memory lives out here)
  const wasHidden = {}
  const withBadge = (el, text) => ({
    prep: () => { A.setView('workflows', true); extras(true); wasHidden[el().id] = el().hidden; el().hidden = false; if (text) text() },
    after: () => { extras(false); if (wasHidden[el().id]) el().hidden = true },
  })
  const lastRow = () => $$('.erow').filter((r) => r.offsetParent).pop()
  const firstStep = () => $('.step') || (A.renderSteps(), $('.step'))
  Object.assign(R, {
    'env-switch': () => ({ target: $('#env-btn') }),
    'var-resolve': () => ({ view: 'request', target: FX.caretPoint(url) }),
    'var-missing': () => ({ view: 'request', target: FX.caretPoint(url), opts: { input: url } }),
    'sync-push': () => ({ real: syncPush }),
    'sync-conflict': () => ({ real: syncConflict }),
    'readiness-change': () => ({ target: $('#sync-badge') }),
    'file-drop': () => ({ real: () => { openImport(true); setTimeout(() => doImport('petstore-openapi.yaml'), 300) } }),
    'import-done': () => ({ real: () => { openImport(true); setTimeout(() => doImport('petstore-openapi.yaml'), 300) } }),
    'sign-in': () => ({ prep: () => { $('#login').hidden = false }, target: $('#login-card'), opts: { first: true }, after: () => { $('#login').hidden = true } }),
    'token-refresh': () => ({ target: $('#token-chip') }),
    'sign-out': () => ({ target: $('#avatar') }),
    'first-welcome': () => ({ real: () => openWelcome() }),
    'step-reorder': () => ({ real: () => { A.setView('workflows', true); setTimeout(() => { const b = $('.step [data-mv="1"]'); if (b) b.click() }, 60) } }),
    'run-stop': () => ({ real: () => { A.setView('workflows', true); setTimeout(() => { $('#run-pass-btn').click(); setTimeout(() => $('#run-stop').click(), 1100) }, 60) } }),
    'step-combo': () => ({ ...withBadge(comboEl, () => { $('#step-combo-n').textContent = '×3' }), target: comboEl(), opts: { n: 3, step: firstStep() } }),
    'step-combo-break': () => ({ ...withBadge(comboEl, () => { $('#step-combo-n').textContent = '×3' }), target: comboEl(), opts: { n: 3, step: firstStep() } }),
    'streak-up': () => ({ ...withBadge(streakEl, () => { $('#green-streak-n').textContent = Math.max(2, streak) }), target: streakEl() }),
    'streak-break': () => ({ ...withBadge(streakEl, () => { $('#green-streak-n').textContent = Math.max(2, streak) }), target: streakEl() }),
    delete: () => ({ real: () => { const r = lastRow(); if (r) A.deleteEndpoint(r) } }),
    undo: () => ({ real: () => { if (S.undo) A.undoDelete(); else { const r = lastRow(); if (r) { A.deleteEndpoint(r); setTimeout(() => A.undoDelete(), 1000) } } } }),
    rename: () => ({ real: () => { const r = $$('.erow').filter((x) => x.offsetParent)[0]; if (!r) return; A.startRename(r); setTimeout(() => { const i = $('.rename-in'); if (i) { i.value = 'Renamed endpoint'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) } }, 450) } }),
    'skeleton-in': () => ({ view: 'request', prep: () => { $('#resp-skel').hidden = false }, target: $('#resp-panel'), after: () => { $('#resp-skel').hidden = true } }),
    'load-done': () => ({ view: 'request', prep: () => A.ensureResp(), target: $('#resp-panel') }),
    'empty-appear': () => ({ view: 'request', prep: () => { A.tab().resp = null; A.renderResponse() }, target: $('#resp-empty') }),
  })

  buildTune()
  A.buildReplay()
  A.buildNotes()
  renderSync()
})()
