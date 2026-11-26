/* The mock working screen, the demo control strip, the Replay panel and the Notes panel. Fake data only. */
;(function () {
  'use strict'
  const $ = (s, r = document) => r.querySelector(s)
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s))
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const raf = () => new Promise((r) => requestAnimationFrame(() => r()))
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  const play = (name, target, opts) => FX.play(name, target, opts)
  const METHOD_COL = { GET: '#3b82f6', POST: '#22c55e', PUT: '#eab308', PATCH: '#f97316', DELETE: '#ef4444' }

  // ------------------------------------------------------------------ icons (lucide-style paths)
  const ICONS = {
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'chevron-right': '<path d="m9 18 6-6-6-6"/>',
    'chevron-down': '<path d="m6 9 6 6 6-6"/>',
    trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="18" r="1"/>',
    send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
    save: '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.9 4.9 1.4 1.4"/><path d="m17.7 17.7 1.4 1.4"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.3 17.7-1.4 1.4"/><path d="m19.1 4.9-1.4 1.4"/>',
    zap: '<path d="M4 14a1 1 0 0 1-.8-1.7l9.9-10.2a.5.5 0 0 1 .9.4l-1.9 6.1A1 1 0 0 0 13 10h7a1 1 0 0 1 .8 1.7l-9.9 10.2a.5.5 0 0 1-.9-.4l1.9-6.1A1 1 0 0 0 11 14z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
    pencil: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M8 16H3v5"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8"/><path d="m17 6 3 3"/>',
    upload: '<path d="M12 3v12"/><path d="m7 8 5-5 5 5"/><path d="M5 21h14"/>',
    square: '<rect width="12" height="12" x="6" y="6" rx="1"/>',
    'arrow-up': '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
    'arrow-down': '<path d="M12 5v14"/><path d="m19 12-7 7-7-7"/>',
    braces: '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
  }
  const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`
  function hydrate(root) {
    $$('[data-ic]', root).forEach((el) => {
      if (!el.firstChild) el.innerHTML = icon(el.dataset.ic)
    })
  }

  // ------------------------------------------------------------------ fake data
  const ep = (id, method, name, url, extra) => ({ id, method, name, url, ...extra })
  const TREE = [
    { id: 'f-pets', name: 'Pets', open: true, items: [
      ep('e1', 'GET', 'List pets', '{{baseUrl}}/pets?limit=20'),
      ep('e2', 'POST', 'Create pet', '{{baseUrl}}/pets'),
      ep('e3', 'GET', 'Get pet', '{{baseUrl}}/pets/42'),
      ep('e4', 'PUT', 'Replace pet', '{{baseUrl}}/pets/42'),
      ep('e5', 'DELETE', 'Delete pet', '{{baseUrl}}/pets/42'),
    ] },
    { id: 'f-orders', name: 'Orders', open: true, items: [
      ep('e6', 'GET', 'List orders', '{{baseUrl}}/orders'),
      ep('e7', 'POST', 'Create order', '{{baseUrl}}/orders'),
      ep('e8', 'PATCH', 'Update order', '{{baseUrl}}/orders/7'),
      ep('e9', 'DELETE', 'Cancel order', '{{baseUrl}}/orders/7'),
    ] },
    { id: 'f-users', name: 'Users', open: true, items: [
      ep('e10', 'POST', 'Log in', '{{baseUrl}}/auth/login'),
      ep('e11', 'GET', 'Current user', '{{baseUrl}}/users/me'),
      ep('e12', 'PATCH', 'Update profile', '{{baseUrl}}/users/me'),
    ] },
    { id: 'f-billing', name: 'Billing', open: false, items: [
      ep('e13', 'GET', 'List invoices', '{{baseUrl}}/invoices'),
      ep('e14', 'POST', 'Pay invoice', '{{baseUrl}}/invoices/9/pay'),
      ep('e15', 'GET', 'Get invoice', '{{baseUrl}}/invoices/9'),
    ] },
  ]
  const allEps = () => TREE.flatMap((f) => f.items.map((e) => ({ ...e, folder: f.name })))
  const byId = (id) => allEps().find((e) => e.id === id)
  const findEp = (id) => TREE.flatMap((f) => f.items).find((e) => e.id === id)

  const row = (k, v, on = true) => ({ on, k, v })
  function makeTab(e) {
    const body = ['POST', 'PUT', 'PATCH'].includes(e.method)
    return {
      id: 't' + Math.random().toString(36).slice(2, 8),
      epId: e.id,
      name: e.name,
      method: e.method,
      url: e.url,
      params: e.method === 'GET' ? [row('limit', '20'), row('status', 'available'), row('sort', 'name', false)] : [],
      headers: [row('Accept', 'application/json'), row('Authorization', 'Bearer {{token}}')],
      body: { mode: 'fields', raw: '{\n  "name": "Mochi"\n}', rows: body ? [row('name', 'Mochi'), row('species', 'cat'), row('age', '3')] : [] },
      auth: { type: 'bearer', token: '{{token}}' },
      sub: 'params',
      rsub: 'body',
      dirty: false,
      resp: null,
    }
  }

  const S = {
    tabs: [],
    active: null,
    view: 'request',
    menuOpen: false,
    projOpen: false,
    palette: { open: false, results: [], sel: 0 },
    varsOpen: false,
    sending: false,
    running: false,
    conflicts: new Set(),
    undo: null,
    stop: false,
    rules: { id: [true, false], name: [true, false], species: [true, false], age: [false, true], owner_email: [false, true], vaccinated: [false, false], notes: [false, true] },
  }
  const tab = () => S.tabs.find((t) => t.id === S.active)

  // ------------------------------------------------------------------ tabs
  const ghost = (el) => {
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { getBoundingClientRect: () => r }
  }
  function renderTabs() {
    $('#tabs').innerHTML = S.tabs
      .map(
        (t) => `<div class="rtab${t.id === S.active ? ' active' : ''}" role="tab" tabindex="0" aria-selected="${t.id === S.active}" data-id="${t.id}">
          <span class="m m-${t.method}" style="width:auto">${t.method}</span><span class="tname">${esc(t.name)}</span>${t.dirty ? '<i class="tdirty" title="Unsaved changes"></i>' : ''}
          <button class="tclose" aria-label="Close ${esc(t.name)}">${icon('x')}</button></div>`,
      )
      .join('')
    syncTree()
  }
  const tabEl = (id) => $(`.rtab[data-id="${id}"]`)
  function openEndpoint(epId) {
    const found = S.tabs.find((t) => t.epId === epId)
    if (found) return switchTab(found.id)
    const t = makeTab(byId(epId))
    S.tabs.push(t)
    S.active = t.id
    renderTabs()
    renderRequest()
    renderResponse()
    setView('request', true)
    play('tab-open', tabEl(t.id))
  }
  function openNewTab() {
    const t = makeTab({ id: 'new', method: 'GET', name: 'Untitled request', url: '{{baseUrl}}/' })
    t.epId = 'new-' + t.id
    S.tabs.push(t)
    S.active = t.id
    renderTabs()
    renderRequest()
    renderResponse()
    setView('request', true)
    play('tab-open', tabEl(t.id))
  }
  function switchTab(id, silent) {
    if (id === S.active) return
    const old = ghost(tabEl(S.active))
    S.active = id
    renderTabs()
    renderRequest()
    renderResponse()
    if (!silent) play('tab-switch', tabEl(id), { from: old })
  }
  function closeTab(id, silent) {
    const idx = S.tabs.findIndex((t) => t.id === id)
    if (idx < 0) return
    const el = tabEl(id)
    if (!silent) play('tab-close', el)
    setTimeout(() => {
      S.tabs.splice(idx, 1)
      if (S.active === id) S.active = (S.tabs[idx] || S.tabs[idx - 1] || {}).id || null
      if (!S.tabs.length) {
        const t = makeTab(byId('e1'))
        S.tabs.push(t)
        S.active = t.id
      }
      renderTabs()
      renderRequest()
      renderResponse()
    }, silent ? 0 : 170)
  }

  // ------------------------------------------------------------------ sidebar tree
  function renderTree() {
    $('#tree-inner').innerHTML = TREE.map(
      (f) => `<div class="folder" data-f="${f.id}">
        <div class="frow${f.open ? ' open' : ''}" data-f="${f.id}" role="button" tabindex="0"><span class="ic chev">${icon('chevron-right')}</span><span class="ic">${icon('folder')}</span>${f.name}</div>
        <div class="folder-kids"${f.open ? '' : ' hidden'}>${f.items
          .map((e) => `<div class="erow${S.conflicts.has(e.id) ? ' conflict' : ''}" data-e="${e.id}" role="button" tabindex="0"><span class="m m-${e.method}">${e.method}</span><span class="ename">${esc(e.name)}</span><span class="erow-act"><button class="icon-btn" data-act="rename" aria-label="Rename ${esc(e.name)}">${icon('pencil')}</button><button class="icon-btn" data-act="delete" aria-label="Delete ${esc(e.name)}">${icon('trash')}</button></span></div>`)
          .join('')}</div></div>`,
    ).join('')
    syncTree()
  }
  function syncTree() {
    const t = tab()
    $$('.erow').forEach((r) => r.classList.toggle('selected', !!t && r.dataset.e === t.epId))
  }
  function startRename(rowEl) {
    const id = rowEl.dataset.e
    const ep = findEp(id)
    const span = $('.ename', rowEl)
    const input = document.createElement('input')
    input.className = 'rename-in'
    input.value = ep.name
    input.setAttribute('aria-label', 'New name')
    span.replaceWith(input)
    input.focus()
    input.select()
    let done = false
    const commit = (ok) => {
      if (done) return
      done = true
      const v = input.value.trim()
      const changed = ok && v && v !== ep.name
      if (changed) {
        ep.name = v
        S.tabs.forEach((t) => { if (t.epId === id) t.name = v })
      }
      renderTree()
      if (changed) { renderTabs(); play('rename', $(`.erow[data-e="${id}"] .ename`)) }
    }
    input.addEventListener('keydown', (k) => { if (k.key === 'Enter') commit(true); else if (k.key === 'Escape') commit(false); k.stopPropagation() })
    input.addEventListener('blur', () => commit(true))
  }
  function deleteEndpoint(rowEl) {
    const id = rowEl.dataset.e
    const f = TREE.find((x) => x.items.some((i) => i.id === id))
    const idx = f.items.findIndex((i) => i.id === id)
    const ep = f.items[idx]
    play('delete', rowEl)
    setTimeout(() => {
      f.items.splice(idx, 1)
      S.conflicts.delete(id)
      S.undo = { ep, fid: f.id, idx }
      renderTree()
      toast('info', `Deleted “${ep.name}”`, { action: { label: 'Undo', fn: undoDelete } })
    }, 180)
  }
  function undoDelete() {
    const u = S.undo
    if (!u) return
    S.undo = null
    TREE.find((x) => x.id === u.fid).items.splice(u.idx, 0, u.ep)
    renderTree()
    play('undo', $(`.erow[data-e="${u.ep.id}"]`))
  }
  function toggleFolder(fid, silent) {
    const f = TREE.find((x) => x.id === fid)
    const rowEl = $(`.frow[data-f="${fid}"]`)
    const kids = rowEl.nextElementSibling
    f.open = !f.open
    rowEl.classList.toggle('open', f.open)
    if (!silent) play('folder-toggle', rowEl, { open: f.open })
    if (f.open) {
      kids.hidden = false
      kids.animate([{ height: '0px', opacity: 0 }, { height: kids.scrollHeight + 'px', opacity: 1 }], { duration: 170, easing: 'ease-out' })
    } else {
      const a = kids.animate([{ height: kids.scrollHeight + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 150, easing: 'ease-in' })
      a.onfinish = () => { if (!f.open) kids.hidden = true }
    }
  }

  // ------------------------------------------------------------------ request panel
  const curList = () => {
    const t = tab()
    return t.sub === 'params' ? t.params : t.sub === 'headers' ? t.headers : t.body.rows
  }
  function kvRowHtml(r, i) {
    return `<div class="kv-row${r.on ? '' : ' off'}" data-i="${i}"><span class="grip" aria-label="Drag to reorder">${icon('grip')}</span>
      <input type="checkbox" class="chk" aria-label="Enabled"${r.on ? ' checked' : ''}>
      <input class="fxin k" value="${esc(r.k)}" placeholder="key" aria-label="Key" spellcheck="false">
      <input class="fxin v" value="${esc(r.v)}" placeholder="value" aria-label="Value" spellcheck="false">
      <button class="icon-btn kv-del" aria-label="Remove row">${icon('trash')}</button></div>`
  }
  function renderPanel() {
    const t = tab()
    const el = $('#req-panel')
    $$('[data-sub]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sub === t.sub)))
    if (t.sub === 'auth') {
      el.innerHTML = `<div class="auth-grid"><label>Type</label><select id="auth-type" class="small-input"><option value="none"${t.auth.type === 'none' ? ' selected' : ''}>No auth</option><option value="bearer"${t.auth.type === 'bearer' ? ' selected' : ''}>Bearer token</option><option value="basic"${t.auth.type === 'basic' ? ' selected' : ''}>Basic</option></select>
        <label>Token</label><input id="auth-token" class="fxin small-input" value="${esc(t.auth.token)}" placeholder="{{token}}"></div>`
      return
    }
    if (t.sub === 'body') {
      const fields = t.body.mode === 'fields'
      el.innerHTML = `<div class="body-switch"><button data-bmode="fields" aria-pressed="${fields}">Fields</button><button data-bmode="raw" aria-pressed="${!fields}">Raw</button></div>
        ${fields ? kvBlock(t.body.rows) : `<textarea class="raw fxin" id="raw-body" spellcheck="false">${esc(t.body.raw)}</textarea>`}`
      return
    }
    el.innerHTML = kvBlock(curList())
  }
  function kvBlock(rows) {
    return `${rows.length ? '<div class="kv-head"><span></span><span></span><span>Key</span><span>Value</span><span></span></div>' : '<p class="muted" style="margin:0 0 6px">Nothing here yet.</p>'}
      <div class="kv-list">${rows.map(kvRowHtml).join('')}</div><button class="btn kv-add" id="kv-add">${icon('plus')} Add row</button>`
  }
  function updateCounts() {
    const t = tab()
    $('#cnt-params').textContent = t.params.filter((r) => r.on).length
    $('#cnt-headers').textContent = t.headers.filter((r) => r.on).length
  }
  function renderUrlBack() {
    const v = $('#url').value
    $('#url-back').innerHTML = esc(v).replace(/\{\{([^}]+)\}\}/g, (m, name) => `<span class="var${['baseUrl', 'token', 'apiKey', 'tenantId'].includes(name.trim()) ? '' : ' miss'}">${m}</span>`)
  }
  function renderRequest() {
    const t = tab()
    const m = $('#method')
    m.value = t.method
    m.className = 'method-select m-' + t.method
    $('#url').value = t.url
    renderUrlBack()
    renderPanel()
    updateCounts()
  }
  function markDirty() {
    const t = tab()
    if (!t.dirty) {
      t.dirty = true
      const el = tabEl(t.id)
      if (el && !$('.tdirty', el)) $('.tname', el).insertAdjacentHTML('afterend', '<i class="tdirty" title="Unsaved changes"></i>')
    }
    setSaveStatus('unsaved')
  }
  function setSaveStatus(kind) {
    const s = $('#save-status')
    s.className = 'save-status ' + kind
    $('span', s).textContent = kind === 'saved' ? 'Saved' : kind === 'saving' ? 'Saving…' : 'Unsaved changes'
  }
  function doSave() {
    const t = tab()
    setSaveStatus('saving')
    play('save', $('#save-btn'))
    setTimeout(() => {
      t.dirty = false
      const d = $('.tdirty', tabEl(t.id) || document)
      if (d) d.remove()
      setSaveStatus(S.tabs.some((x) => x.dirty) ? 'unsaved' : 'saved')
    }, 380)
  }

  // ------------------------------------------------------------------ response
  const FAKE_PETS = ['Mochi', 'Biscuit', 'Nori', 'Pixel', 'Tofu', 'Kumo'].map((n, i) => ({ id: 40 + i, name: n, species: i % 2 ? 'dog' : 'cat', age: 1 + i, vaccinated: i % 3 !== 0, tags: ['indoor', 'friendly'] }))
  function fakeResponse(status) {
    const heads = { 'content-type': 'application/json', 'x-request-id': '01J9ZK3Q7M', 'cache-control': 'no-store' }
    let body
    if (status === 0) return { status: 0, text: 'Network error', ms: 0, size: 0, body: null, heads: {} }
    if (status === 200) body = { data: FAKE_PETS, meta: { page: 1, per_page: 20, total: 6 } }
    else if (status === 201) body = { data: { id: 99, name: 'Mochi', species: 'cat', age: 3, created_at: '2026-11-26T09:14:02Z' } }
    else if (status === 301) { body = null; heads.location = 'https://staging.petstore.dev/v2/pets' }
    else if (status === 404) body = { message: 'Pet not found', code: 'not_found' }
    else if (status === 422) body = { message: 'The given data was invalid.', errors: { name: ['The name field is required.'], age: ['The age must be a number.'] } }
    else body = { message: 'Server error', trace_id: '9f3b2c', hint: 'Retry later' }
    const text = { 200: 'OK', 201: 'Created', 301: 'Moved Permanently', 404: 'Not Found', 422: 'Unprocessable', 500: 'Internal Server Error' }[status]
    const ms = 90 + Math.floor(Math.random() * 180)
    return { status, text, ms, size: body ? JSON.stringify(body).length : 0, body, heads }
  }
  const stColour = (s) => (s === 0 || s >= 500 ? 'var(--bad)' : s >= 400 ? 'var(--warn)' : s >= 300 ? 'var(--info)' : 'var(--ok)')
  function hl(json) {
    return esc(json).replace(/("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null)\b|(-?\d+\.?\d*)/g, (m, str, colon, b, n) => {
      if (str) return colon ? `<span class="j-k">${str}</span>${colon}` : `<span class="j-s">${str}</span>`
      if (b) return `<span class="j-b">${b}</span>`
      return `<span class="j-n">${n}</span>`
    })
  }
  function renderResponse() {
    const t = tab()
    const r = t.resp
    $('#resp-empty').hidden = !!r
    $('#resp-content').hidden = !r
    if (!r) return
    const banner = $('#status-banner')
    banner.style.setProperty('--st', stColour(r.status))
    $('#status-text').textContent = r.status === 0 ? 'Network error' : `${r.status} ${r.text}`
    $('#status-meta').textContent = r.status === 0 ? 'No response · request timed out' : `${r.ms} ms · ${(r.size / 1024).toFixed(2)} KB`
    $$('[data-rsub]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.rsub === t.rsub)))
    const pre = $('#resp-pre')
    if (r.status === 0) pre.innerHTML = '<span class="muted">Could not reach staging.petstore.dev.\nCheck your connection and retry.</span>'
    else if (t.rsub === 'headers') pre.innerHTML = Object.entries(r.heads).map(([k, v]) => `<span class="j-k">${esc(k)}</span>: ${esc(v)}`).join('\n')
    else pre.innerHTML = r.body ? hl(JSON.stringify(r.body, null, 2)) : '<span class="muted">(empty body)</span>'
  }
  async function doSend() {
    if (S.sending) return
    const t = tab()
    S.sending = true
    $('#send').classList.add('busy')
    $('#send-label').textContent = 'Sending…'
    const status = Number($('#mock-reply').value)
    $('#resp-skel').hidden = false
    play('skeleton-in', $('#resp-panel'))
    await sleep(520)
    S.sending = false
    $('#send').classList.remove('busy')
    $('#send-label').textContent = 'Send'
    $('#resp-skel').hidden = true
    t.resp = fakeResponse(status)
    if (t.id !== S.active) return
    renderResponse()
    const bad = status === 0 || status >= 400
    play('load-done', $('#resp-panel'))
    play(bad ? 'send-fail' : 'send-ok', $('#send'))
    if (status === 0) play('response-glitch', $('#resp-panel'))
    else play('response-slam', $('#status-banner'), { status, panel: $('#resp-panel') })
  }
  function copyText(btn, text) {
    try { navigator.clipboard && navigator.clipboard.writeText(text).catch(() => {}) } catch (e) { /* file:// may refuse */ }
    const ic = $('.ic', btn)
    if (ic) {
      ic.innerHTML = icon('check')
      setTimeout(() => (ic.innerHTML = icon('copy')), 900)
    }
    play('copy-pop', btn)
  }

  // ------------------------------------------------------------------ views
  function setView(v, silent) {
    if (S.view === v) return
    const oldBtn = ghost($(`.view-btn[data-view="${S.view}"]`))
    S.view = v
    $$('.view').forEach((el) => (el.hidden = el.id !== 'view-' + v))
    $$('.view-btn').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === v)))
    if (!silent) play('subtab-switch', $(`.view-btn[data-view="${v}"]`), { from: oldBtn, panel: $('#view-' + v) })
  }

  // ------------------------------------------------------------------ workflows
  let STEPS = [
    { n: 'Log in', m: 'POST', u: '/auth/login' },
    { n: 'List pets', m: 'GET', u: '/pets' },
    { n: 'Create order', m: 'POST', u: '/orders' },
    { n: 'Pay order', m: 'POST', u: '/orders/7/pay' },
    { n: 'Verify receipt', m: 'GET', u: '/orders/7' },
  ]
  function renderSteps(states = []) {
    $('#steps').innerHTML = STEPS.map((s, i) => {
      const st = states[i] || {}
      const status = st.status || 'pending'
      const mark = status === 'ok' ? icon('check') : status === 'fail' ? icon('x') : i + 1
      return `<div class="step ${status}" data-i="${i}"><span class="step-mv"><button class="icon-btn" data-mv="-1" aria-label="Move ${s.n} up">${icon('arrow-up')}</button><button class="icon-btn" data-mv="1" aria-label="Move ${s.n} down">${icon('arrow-down')}</button></span><span class="idx">${mark}</span><span class="m m-${s.m}">${s.m}</span><div><div class="sname">${s.n}</div><div class="surl">{{baseUrl}}${s.u}</div></div>
        <span class="smeta">${status === 'running' ? 'running…' : status === 'ok' ? `${st.ms} ms · 200` : status === 'fail' ? `${st.ms} ms · 402 Payment required` : status === 'skipped' ? 'skipped' : status === 'cancelled' ? 'cancelled' : 'waiting'}</span></div>`
    }).join('')
  }
  function showBanner(kind, detail) {
    const b = $('#run-banner')
    b.hidden = false
    b.className = 'run-banner ' + kind
    b.innerHTML = kind === 'stop' ? `<span>Run stopped</span><small>${detail || 'Stopped by you'}</small>` : kind === 'pass' ? `<span>Run passed</span><small>${detail || '5 of 5 steps · 2.1 s'}</small>` : `<span>Run failed</span><small>${detail || 'Step 4 “Pay order” returned 402 · 1 of 5 failed'}</small>`
  }
  async function runWorkflow(mode) {
    if (S.running) return
    S.running = true
    S.stop = false
    $$('#view-workflows .btn').forEach((b) => (b.disabled = true))
    $('#run-stop').disabled = false
    $('#run-banner').hidden = true
    const states = []
    renderSteps(states)
    if (window.RunFX) window.RunFX.runStart()
    play('run-start', $(mode === 'pass' ? '#run-pass-btn' : '#run-fail-btn'))
    await sleep(300)
    let failed = false
    let stopped = false
    for (let i = 0; i < STEPS.length; i++) {
      if (failed || stopped) { states[i] = { status: 'skipped' }; continue }
      states[i] = { status: 'running' }
      renderSteps(states)
      await sleep(520)
      if (S.stop) {
        states[i] = { status: 'cancelled' }
        stopped = true
        renderSteps(states)
        play('run-stop', $(`.step[data-i="${i}"]`))
        continue
      }
      const ms = 80 + Math.floor(Math.random() * 200)
      if (mode === 'fail' && i === 3) {
        states[i] = { status: 'fail', ms }
        failed = true
        renderSteps(states)
        if (window.RunFX) window.RunFX.stepFail($(`.step[data-i="${i}"]`))
      } else {
        states[i] = { status: 'ok', ms }
        renderSteps(states)
        play('run-charge', $(`.step[data-i="${i}"]`))
        if (window.RunFX) window.RunFX.stepPass($(`.step[data-i="${i}"]`))
      }
    }
    renderSteps(states)
    await sleep(260)
    showBanner(stopped ? 'stop' : failed ? 'fail' : 'pass')
    await raf()
    if (!stopped) play(failed ? 'run-fail' : 'run-pass', $('#run-banner'))
    if (window.RunFX) window.RunFX.runEnd(stopped ? 'stop' : failed ? 'fail' : 'pass')
    $$('#view-workflows .btn').forEach((b) => (b.disabled = false))
    $('#run-stop').disabled = true
    S.running = false
  }

  // ------------------------------------------------------------------ field rules
  const FIELDS = [['id', 'ulid'], ['name', 'string'], ['species', 'enum'], ['age', 'integer'], ['owner_email', 'string'], ['vaccinated', 'boolean'], ['notes', 'string']]
  function renderRules() {
    $('#rules').innerHTML = `<table><thead><tr><th>Field</th><th>Type</th><th>Required</th><th>Nullable</th><th>Example</th></tr></thead><tbody>${FIELDS.map(
      ([f, t]) => `<tr><td class="f">${f}</td><td class="t">${t}</td>
      <td><label><input type="checkbox" class="chk" data-f="${f}" data-k="0"${S.rules[f][0] ? ' checked' : ''}> <span class="muted">required</span></label></td>
      <td><label><input type="checkbox" class="chk" data-f="${f}" data-k="1"${S.rules[f][1] ? ' checked' : ''}> <span class="muted">nullable</span></label></td>
      <td class="t">${{ id: '01J9ZK3Q7M', name: 'Mochi', species: 'cat', age: '3', owner_email: 'sam@example.com', vaccinated: 'true', notes: 'Likes naps' }[f]}</td></tr>`,
    ).join('')}</tbody></table>`
  }

  // ------------------------------------------------------------------ toasts
  function toast(kind, msg, opts = {}) {
    const el = document.createElement('div')
    el.className = 'toast ' + kind
    el.innerHTML = `<span class="ic">${icon(kind === 'error' ? 'x' : 'check')}</span><span>${esc(msg)}</span>`
    const dismiss = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220) }
    if (opts.action) {
      const b = document.createElement('button')
      b.className = 'link-btn'
      b.style.marginLeft = '10px'
      b.textContent = opts.action.label
      b.addEventListener('click', () => { opts.action.fn(); dismiss() })
      el.appendChild(b)
    }
    $('#toasts').appendChild(el)
    setTimeout(() => play('toast', el), 130)
    setTimeout(dismiss, opts.action ? 7000 : 3600)
  }
  const TOAST_MSG = { success: 'Saved to Petstore API', error: 'Could not reach the server', info: 'Environment switched to Staging' }

  // ------------------------------------------------------------------ menus and theme
  function toggleMenu(force, silent) {
    const open = force != null ? force : !S.menuOpen
    if (open === S.menuOpen) return
    const menu = $('#menu')
    if (open) {
      menu.hidden = false
      S.menuOpen = true
      $('#avatar').setAttribute('aria-expanded', 'true')
      if (!silent) play('menu-toggle', $('#avatar'), { open: true, menu })
    } else {
      if (!silent) play('menu-toggle', $('#avatar'), { open: false, menu })
      S.menuOpen = false
      menu.hidden = true
      $('#avatar').setAttribute('aria-expanded', 'false')
    }
  }
  function toggleProj(force) {
    const open = force != null ? force : !S.projOpen
    if (open === S.projOpen) return
    const menu = $('#proj-menu')
    S.projOpen = open
    $('#proj-btn').setAttribute('aria-expanded', String(open))
    if (open) {
      menu.innerHTML = ['Petstore API', 'Billing Service', 'Mobile Gateway'].map((p) => `<button class="menu-item" data-proj="${p}">${icon('folder')} ${p}</button>`).join('')
      menu.hidden = false
      play('menu-toggle', $('#proj-btn'), { open: true, menu })
    } else {
      play('menu-toggle', $('#proj-btn'), { open: false, menu })
      menu.hidden = true
    }
  }
  function setWorld(w) {
    document.documentElement.classList.toggle('dark', w === 'duelist')
    $$('#seg-world button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.world === w)))
  }
  const world = () => FX.currentWorld()
  function toggleTheme() {
    setWorld(world() === 'wanderer' ? 'duelist' : 'wanderer')
    play('theme', S.menuOpen ? $('#theme-item') : $('#avatar'))
  }
  function setEnabled(on, byUser) {
    const was = FX.state.enabled
    FX.state.enabled = on
    document.body.classList.toggle('fx-off', !on)
    $('#master').setAttribute('aria-pressed', String(on))
    $('#master').textContent = 'Effects: ' + (on ? 'ON' : 'OFF')
    $('#fx-switch').setAttribute('aria-checked', String(on))
    if (!on) FX.stopAll()
    updateHoverGlow()
    if (on && !was && byUser) play('fx-power-up', S.menuOpen ? $('#fx-switch') : $('#avatar'))
    if (!on) setNow('Effects are off')
  }
  function updateHoverGlow() {
    document.body.classList.toggle('fx-hoverglow', FX.state.enabled && FX.LEVELS[FX.state.level].n >= 1)
  }
  function setLevel(l) {
    FX.state.level = l
    document.body.className = document.body.className.replace(/fx-lvl-\d/, 'fx-lvl-' + FX.LEVELS[l].n)
    $$('#seg-level button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === l)))
    updateHoverGlow()
  }

  // ------------------------------------------------------------------ Search everywhere
  const ACTIONS = [
    { kind: 'action', name: 'Toggle theme', path: '', run: () => toggleTheme() },
    { kind: 'action', name: 'Toggle anime effects', path: '', run: () => setEnabled(!FX.state.enabled, true) },
    { kind: 'action', name: 'Open Workflows', path: '', run: () => setView('workflows') },
    { kind: 'action', name: 'Open Variables', path: '', run: () => openVars() },
    { kind: 'action', name: 'New request', path: '', run: () => openNewTab() },
  ]
  const searchItems = () => [
    ...allEps().map((e) => ({ kind: e.method, name: e.name, path: e.url.replace('{{baseUrl}}', ''), run: () => openEndpoint(e.id) })),
    ...TREE.map((f) => ({ kind: 'folder', name: f.name, path: '', run: () => { const r = $(`.frow[data-f="${f.id}"]`); if (r && !f.open) toggleFolder(f.id) } })),
    ...ACTIONS,
  ]
  function searchResults(q) {
    q = q.trim().toLowerCase()
    const SEARCH_ITEMS = searchItems()
    const hits = q ? SEARCH_ITEMS.filter((i) => (i.name + ' ' + i.path + ' ' + i.kind).toLowerCase().includes(q)) : SEARCH_ITEMS.filter((i) => i.kind !== 'folder').slice(0, 8)
    return hits.slice(0, 8)
  }
  function renderPalette() {
    const P = S.palette
    $('#palette-list').innerHTML = P.results.length
      ? P.results
          .map((r, i) => `<div class="prow${i === P.sel ? ' sel' : ''}" role="option" data-i="${i}">${['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(r.kind) ? `<span class="m m-${r.kind}">${r.kind}</span>` : `<span class="ic">${icon(r.kind === 'folder' ? 'folder' : 'zap')}</span>`}<span>${esc(r.name)}</span><span class="ppath">${esc(r.path)}</span><span class="pkind">${['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(r.kind) ? 'endpoint' : r.kind}</span></div>`)
          .join('')
      : '<div class="pempty">No results</div>'
  }
  async function openPalette(silent) {
    if (S.palette.open) return
    S.palette.open = true
    S.palette.sel = 0
    S.palette.results = searchResults('')
    $('#palette').hidden = false
    $('#palette-input').value = ''
    renderPalette()
    $('#palette-input').focus()
    if (!silent) {
      play('search-open', $('#palette-box'))
      play('search-results', $('#palette-list'), { rows: $$('.prow') })
    }
  }
  function closePalette() {
    if (!S.palette.open) return
    S.palette.open = false
    $('#palette').hidden = true
  }
  function choosePalette(i) {
    const r = S.palette.results[i]
    if (!r) return
    play('search-choose', $$('.prow')[i])
    closePalette()
    setTimeout(() => r.run(), 40)
  }

  // ------------------------------------------------------------------ Variables dialog
  const VARS = [['baseUrl', 'https://staging.petstore.dev/v2'], ['token', 'sk_live_••••••••••••'], ['apiKey', 'pk_test_51Hx••••'], ['tenantId', 'ten_01J9ZK3Q']]
  function openVars(silent) {
    if (S.varsOpen) return
    S.varsOpen = true
    $('#vars-list').innerHTML = VARS.map(([k, v]) => `<div class="var-row"><code>{{${k}}}</code><span class="val">${esc(v)}</span><button class="icon-btn copy-btn" data-copy="${esc(v)}" aria-label="Copy ${k}">${icon('copy')}</button></div>`).join('')
    $('#dialog').hidden = false
    if (!silent) play('dialog-open', $('#dialog-box'))
  }
  function closeVars(silent) {
    if (!S.varsOpen) return
    S.varsOpen = false
    if (!silent) play('dialog-close', $('#dialog-box'))
    setTimeout(() => { if (!S.varsOpen) $('#dialog').hidden = true }, silent ? 0 : 170)
  }

  // ------------------------------------------------------------------ drag and drop of rows
  function startDrag(e, grip) {
    const rowEl = grip.closest('.kv-row')
    const list = rowEl.parentElement
    e.preventDefault()
    try { grip.setPointerCapture(e.pointerId) } catch (err) { /* synthetic pointer */ }
    let startY = e.clientY
    rowEl.classList.add('dragging')
    play('row-pickup', rowEl)
    const move = (ev) => {
      let dy = ev.clientY - startY
      const rows = $$('.kv-row', list)
      const idx = rows.indexOf(rowEl)
      const next = rows[idx + 1]
      const prev = rows[idx - 1]
      if (next && dy > next.offsetHeight / 2) {
        list.insertBefore(next, rowEl)
        startY += next.offsetHeight
        dy = ev.clientY - startY
      } else if (prev && dy < -prev.offsetHeight / 2) {
        list.insertBefore(rowEl, prev)
        startY -= prev.offsetHeight
        dy = ev.clientY - startY
      }
      rowEl.style.transform = `translateY(${dy}px)`
    }
    const up = () => {
      grip.removeEventListener('pointermove', move)
      grip.removeEventListener('pointerup', up)
      grip.removeEventListener('pointercancel', up)
      const arr = curList()
      const order = $$('.kv-row', list).map((r) => Number(r.dataset.i))
      const next = order.map((i) => arr[i])
      arr.splice(0, arr.length, ...next)
      $$('.kv-row', list).forEach((r, i) => (r.dataset.i = i))
      rowEl.style.transform = ''
      rowEl.classList.remove('dragging')
      markDirty()
      play('row-drop', rowEl)
    }
    grip.addEventListener('pointermove', move)
    grip.addEventListener('pointerup', up)
    grip.addEventListener('pointercancel', up)
  }

  // ------------------------------------------------------------------ wiring
  function wire() {
    // top-level views
    $('#views').addEventListener('click', (e) => { const b = e.target.closest('.view-btn'); if (b) setView(b.dataset.view) })

    // tree
    const tree = $('#tree')
    tree.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')
      if (act) return act.dataset.act === 'rename' ? startRename(act.closest('.erow')) : deleteEndpoint(act.closest('.erow'))
      if (e.target.closest('.rename-in')) return
      const f = e.target.closest('.frow')
      if (f) return toggleFolder(f.dataset.f)
      const r = e.target.closest('.erow')
      if (r) {
        openEndpoint(r.dataset.e)
        play('endpoint-select', r)
      }
    })
    tree.addEventListener('keydown', (e) => { if (e.target.matches('.erow, .frow') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.target.click() } })
    tree.addEventListener('mouseover', (e) => {
      const r = e.target.closest('.erow, .frow')
      if (r && !r.contains(e.relatedTarget)) play('tree-hover', r)
    })
    $('#new-req').addEventListener('click', openNewTab)

    // tabs
    $('#tabs').addEventListener('click', (e) => {
      const t = e.target.closest('.rtab')
      if (!t) return
      if (e.target.closest('.tclose')) return closeTab(t.dataset.id)
      switchTab(t.dataset.id)
    })
    $('#tabs').addEventListener('auxclick', (e) => { const t = e.target.closest('.rtab'); if (t && e.button === 1) closeTab(t.dataset.id) })
    $('#tabs').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('rtab')) { e.preventDefault(); switchTab(e.target.dataset.id) } })
    $('#tab-plus').addEventListener('click', openNewTab)

    // request line
    $('#method').addEventListener('change', (e) => {
      const t = tab()
      t.method = e.target.value
      e.target.className = 'method-select m-' + t.method
      const te = tabEl(t.id)
      if (te) $('.m', te).textContent = t.method, ($('.m', te).className = 'm m-' + t.method)
      markDirty()
      play('method-change', e.target, { colour: METHOD_COL[t.method], name: t.method, bar: $('#url-wrap') })
    })
    const url = $('#url')
    url.addEventListener('input', () => { tab().url = url.value; renderUrlBack(); markDirty() })
    url.addEventListener('scroll', () => { $('#url-back').scrollLeft = url.scrollLeft })
    $('#send').addEventListener('pointerdown', () => play('send-press', $('#send')))
    $('#send').addEventListener('mouseenter', () => play('send-hover', $('#send')))
    $('#send').addEventListener('click', doSend)
    $('#save-btn').addEventListener('click', doSave)

    // sub-tabs (request + response)
    $('#req-subtabs').addEventListener('click', (e) => {
      const b = e.target.closest('.subtab')
      if (!b || b.dataset.sub === tab().sub) return
      const old = ghost($(`.subtab[data-sub="${tab().sub}"]`))
      tab().sub = b.dataset.sub
      renderPanel()
      play('subtab-switch', $(`.subtab[data-sub="${tab().sub}"]`), { from: old, panel: $('#req-panel') })
    })
    $('#resp-subtabs').addEventListener('click', (e) => {
      const b = e.target.closest('.subtab')
      if (!b || b.dataset.rsub === tab().rsub) return
      const old = ghost($(`.subtab[data-rsub="${tab().rsub}"]`))
      tab().rsub = b.dataset.rsub
      renderResponse()
      play('subtab-switch', b, { from: old, panel: $('#resp-body') })
    })
    $('#copy-resp').addEventListener('click', (e) => copyText(e.currentTarget, $('#resp-pre').textContent))

    // request panel (delegated, rows are re-rendered)
    const panel = $('#req-panel')
    panel.addEventListener('change', (e) => {
      const t = e.target
      if (t.classList.contains('chk')) {
        const r = t.closest('.kv-row')
        curList()[Number(r.dataset.i)].on = t.checked
        r.classList.toggle('off', !t.checked)
        updateCounts()
        markDirty()
        play(t.checked ? 'tick' : 'untick', t)
      } else if (t.id === 'auth-type') { tab().auth.type = t.value; markDirty() }
    })
    panel.addEventListener('input', (e) => {
      const t = e.target
      if (t.classList.contains('fxin')) {
        const r = t.closest('.kv-row')
        if (r) { const row = curList()[Number(r.dataset.i)]; if (t.classList.contains('k')) row.k = t.value; else row.v = t.value }
        else if (t.id === 'auth-token') tab().auth.token = t.value
        else if (t.id === 'raw-body') tab().body.raw = t.value
        markDirty()
      }
    })
    panel.addEventListener('click', (e) => {
      const del = e.target.closest('.kv-del')
      if (del) {
        const r = del.closest('.kv-row')
        if (r.dataset.removing) return
        r.dataset.removing = '1'
        play('row-remove', r)
        setTimeout(() => { curList().splice(Number(r.dataset.i), 1); renderPanel(); updateCounts(); markDirty(); if (!curList().length) play('empty-appear', $('#req-panel .muted')) }, 170)
        return
      }
      if (e.target.closest('#kv-add')) {
        curList().push(row('', ''))
        renderPanel()
        updateCounts()
        markDirty()
        const rows = $$('.kv-row', panel)
        play('row-add', rows[rows.length - 1])
        return
      }
      const bm = e.target.closest('[data-bmode]')
      if (bm && bm.dataset.bmode !== tab().body.mode) {
        const old = ghost($(`[data-bmode="${tab().body.mode}"]`))
        tab().body.mode = bm.dataset.bmode
        renderPanel()
        play('subtab-switch', $(`[data-bmode="${bm.dataset.bmode}"]`), { from: old })
      }
    })
    panel.addEventListener('pointerdown', (e) => { const g = e.target.closest('.grip'); if (g) startDrag(e, g) })

    // typing, Enter and focus on every text input in the mock
    const mock = $('#mock')
    mock.addEventListener('input', (e) => {
      const t = e.target
      if (!t.classList || !t.classList.contains('fxin')) return
      const pt = FX.caretPoint(t)
      if (t.id === 'palette-input') {
        play('search-key', pt)
        S.palette.results = searchResults(t.value)
        S.palette.sel = 0
        renderPalette()
        play('search-results', $('#palette-list'), { rows: $$('.prow') })
      } else play('type-key', pt)
    })
    mock.addEventListener('keydown', (e) => {
      const t = e.target
      if (e.key === 'Enter' && t.classList && t.classList.contains('fxin') && t.tagName === 'INPUT' && t.id !== 'palette-input') {
        play('type-enter', t, { cx: FX.caretPoint(t).x })
        if (t.id === 'url') doSend()
      }
    })
    mock.addEventListener('focusin', (e) => {
      const t = e.target
      if (t.classList && t.classList.contains('fxin') && t.id !== 'palette-input' && t.tagName === 'INPUT') play('focus-ignite', t)
    })

    // scroll-edge bump
    const edge = (el) => (e) => {
      if (e.deltaY < 0 && el.scrollTop <= 0) play('scroll-bump', el, { edge: 'top' })
      else if (e.deltaY > 0 && el.scrollTop + el.clientHeight >= el.scrollHeight - 1) play('scroll-bump', el, { edge: 'bottom' })
    }
    $('#tree').addEventListener('wheel', edge($('#tree')), { passive: true })
    $('#resp-body').addEventListener('wheel', edge($('#resp-body')), { passive: true })

    // workflows + rules
    $('#run-pass-btn').addEventListener('click', () => runWorkflow('pass'))
    $('#run-fail-btn').addEventListener('click', () => runWorkflow('fail'))
    $('#run-stop').addEventListener('click', () => { S.stop = true })
    $('#steps').addEventListener('click', (e) => {
      const b = e.target.closest('[data-mv]')
      if (!b || S.running) return
      const i = Number(b.closest('.step').dataset.i)
      const j = i + Number(b.dataset.mv)
      if (j < 0 || j >= STEPS.length) return
      const old = ghost($(`.step[data-i="${i}"]`))
      ;[STEPS[i], STEPS[j]] = [STEPS[j], STEPS[i]]
      $('#run-banner').hidden = true
      renderSteps()
      play('step-reorder', $(`.step[data-i="${j}"]`), { from: old })
    })
    $('#run-reset').addEventListener('click', () => { $('#run-banner').hidden = true; renderSteps() })
    $('#rules').addEventListener('change', (e) => {
      const t = e.target
      if (!t.classList.contains('chk')) return
      S.rules[t.dataset.f][Number(t.dataset.k)] = t.checked
      play(t.checked ? 'tick' : 'untick', t)
    })

    // toasts
    $('#footer').addEventListener('click', (e) => { const b = e.target.closest('[data-toast]'); if (b) toast(b.dataset.toast, TOAST_MSG[b.dataset.toast]) })

    // top bar menus
    $('#avatar').addEventListener('click', () => toggleMenu())
    $('#proj-btn').addEventListener('click', () => toggleProj())
    $('#proj-menu').addEventListener('click', (e) => {
      const b = e.target.closest('[data-proj]')
      if (!b) return
      $('#proj-name').textContent = b.dataset.proj
      toggleProj(false)
      toast('info', 'Switched to ' + b.dataset.proj)
    })
    $('#theme-item').addEventListener('click', toggleTheme)
    $('#fx-switch').addEventListener('click', () => setEnabled(!FX.state.enabled, true))
    document.addEventListener('pointerdown', (e) => {
      if (S.menuOpen && !e.target.closest('#menu') && !e.target.closest('#avatar')) toggleMenu(false)
      if (S.projOpen && !e.target.closest('#proj-menu') && !e.target.closest('#proj-btn')) toggleProj(false)
    })
    $('#open-search').addEventListener('click', () => openPalette())
    $('#open-vars').addEventListener('click', () => openVars())

    // palette
    $('#palette').addEventListener('pointerdown', (e) => { if (e.target.id === 'palette') closePalette() })
    $('#palette-list').addEventListener('click', (e) => { const r = e.target.closest('.prow'); if (r) choosePalette(Number(r.dataset.i)) })
    $('#palette-input').addEventListener('keydown', (e) => {
      const P = S.palette
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        if (!P.results.length) return
        const rows = $$('.prow')
        const old = rows[P.sel]
        P.sel = (P.sel + (e.key === 'ArrowDown' ? 1 : -1) + P.results.length) % P.results.length
        rows.forEach((r, i) => r.classList.toggle('sel', i === P.sel))
        rows[P.sel].scrollIntoView({ block: 'nearest' })
        play('search-move', rows[P.sel], { from: old })
      } else if (e.key === 'Enter') { e.preventDefault(); choosePalette(P.sel) }
    })

    // dialog
    $('#dialog').addEventListener('pointerdown', (e) => { if (e.target.id === 'dialog') closeVars() })
    $('#dialog-x').addEventListener('click', () => closeVars())
    $('#dialog-close').addEventListener('click', () => closeVars())
    $('#vars-list').addEventListener('click', (e) => { const b = e.target.closest('.copy-btn'); if (b) copyText(b, b.dataset.copy) })

    // keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); S.palette.open ? closePalette() : openPalette() }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); doSave() }
      else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doSend() }
      else if (e.key === 'Escape') { closePalette(); closeVars(); toggleMenu(false); toggleProj(false) }
    })

    // demo strip
    $('#seg-world').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setWorld(b.dataset.world) })
    $('#seg-level').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setLevel(b.dataset.level) })
    $('#master').addEventListener('click', () => setEnabled(!FX.state.enabled, true))
    $('#ignore-reduced').addEventListener('change', (e) => { FX.state.ignoreReduced = e.target.checked; updateReducedNote() })
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
      mq.addEventListener ? mq.addEventListener('change', updateReducedNote) : null
    }
  }
  function updateReducedNote() {
    $('#reduced-note').hidden = !(FX.reduced() && !FX.state.ignoreReduced)
  }
  function setNow(text) {
    $('#now').textContent = text
  }

  // ------------------------------------------------------------------ Replay + Notes
  const GROUPS = [
    ['Current (as shipped)', ['send-ok', 'send-fail', 'save', 'run-charge', 'run-pass', 'run-fail', 'toast', 'tick', 'theme']],
    ['New: tabs', ['tab-switch', 'tab-open', 'tab-close']],
    ['New: typing and focus', ['type-key', 'type-enter', 'focus-ignite']],
    ['New: Search everywhere', ['search-open', 'search-key', 'search-results', 'search-move', 'search-choose']],
    ['New: sidebar', ['folder-toggle', 'endpoint-select', 'tree-hover']],
    ['New: request and response', ['method-change', 'subtab-switch', 'send-hover', 'send-press', 'response-slam', 'response-glitch', 'copy-pop', 'run-start']],
    ['New: rows and lists', ['row-add', 'row-remove', 'untick', 'row-pickup', 'row-drop', 'scroll-bump']],
    ['New: menus, dialogs, global', ['menu-toggle', 'dialog-open', 'dialog-close', 'fx-power-up']],
  ]
  const VARIANTS = {
    'response-slam': [['200', { status: 200 }], ['301', { status: 301 }], ['404', { status: 404 }], ['500', { status: 500 }]],
    'method-change': ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map((m) => [m, { colour: METHOD_COL[m], name: m }]),
    'scroll-bump': [['top', { edge: 'top' }], ['bottom', { edge: 'bottom' }]],
  }
  function ensureResp(status = 200) {
    const t = tab()
    if (!t.resp) { t.resp = fakeResponse(status); renderResponse() }
  }
  function ensureRow() {
    const t = tab()
    if (t.sub !== 'params' && t.sub !== 'headers') { t.sub = 'params'; renderPanel() }
    if (!curList().length) { curList().push(row('limit', '20')); renderPanel(); updateCounts() }
  }
  const first = (sel) => $(sel)
  // name -> () => { view, prep(), target, opts, real() }. No entry: just play on def.at.
  const REPLAY = {
    'run-charge': () => ({ view: 'workflows', prep: () => { if (!$('.step')) renderSteps() }, target: first('.step') }),
    'run-pass': () => ({ view: 'workflows', prep: () => showBanner('pass'), target: first('#run-banner') }),
    'run-fail': () => ({ view: 'workflows', prep: () => showBanner('fail'), target: first('#run-banner') }),
    'run-start': () => ({ view: 'workflows', target: first('#run-pass-btn') }),
    toast: () => ({ real: () => toast('info', 'Replayed toast') }),
    theme: () => ({ real: () => toggleTheme() }),
    tick: () => ({ view: 'request', prep: ensureRow, target: first('.kv-row .chk') }),
    untick: () => ({ view: 'request', prep: ensureRow, target: first('.kv-row .chk') }),
    'tab-switch': () => ({ view: 'request', prep: () => { if (S.tabs.length < 2) openEndpoint(S.tabs.some((t) => t.epId === 'e2') ? 'e6' : 'e2') }, target: $$('.rtab').pop(), opts: { from: ghost($$('.rtab')[0]) } }),
    'tab-open': () => ({ view: 'request', real: () => openNewTab() }),
    'tab-close': () => ({ view: 'request', real: () => { if (S.tabs.length < 2) openNewTab(); setTimeout(() => closeTab(S.tabs[S.tabs.length - 1].id), S.tabs.length < 2 ? 500 : 0) } }),
    'type-key': () => ({ view: 'request', target: FX.caretPoint($('#url')) }),
    'type-enter': () => ({ view: 'request', target: first('#url'), opts: { cx: FX.caretPoint($('#url')).x } }),
    'search-open': () => ({ real: () => { closePalette(); openPalette() }, autoClose: true }),
    'search-key': () => ({ prep: () => openPalette(true), target: () => FX.caretPoint($('#palette-input')), autoClose: true }),
    'search-results': () => ({ prep: () => openPalette(true), target: () => $('#palette-list'), opts: () => ({ rows: $$('.prow') }), autoClose: true }),
    'search-move': () => ({ prep: () => openPalette(true), target: () => $$('.prow')[2], opts: () => ({ from: $$('.prow')[1] }), autoClose: true }),
    'search-choose': () => ({ prep: () => openPalette(true), target: () => $$('.prow')[1], autoClose: true }),
    'folder-toggle': () => ({ real: () => toggleFolder('f-pets') }),
    'endpoint-select': () => ({ target: first('.erow') }),
    'tree-hover': () => ({ target: first('.erow') }),
    'method-change': () => ({ view: 'request', target: first('#method') }),
    'subtab-switch': () => ({ view: 'request', target: first('.subtab[data-sub="headers"]'), opts: { from: ghost($('.subtab[data-sub="params"]')), panel: $('#req-panel') } }),
    'send-hover': () => ({ view: 'request', target: first('#send'), opts: { replay: true } }),
    'response-slam': () => ({ view: 'request', prep: () => ensureResp(), target: first('#status-banner'), opts: { panel: $('#resp-panel') } }),
    'response-glitch': () => ({ view: 'request', prep: () => ensureResp(), target: first('#resp-panel') }),
    'copy-pop': () => ({ view: 'request', prep: () => ensureResp(), target: first('#copy-resp') }),
    'row-add': () => ({ view: 'request', real: () => { ensureRow(); const l = curList(); l.push(row('', '')); renderPanel(); updateCounts(); const r = $$('.kv-row'); play('row-add', r[r.length - 1]) } }),
    'row-remove': () => ({ view: 'request', real: () => { ensureRow(); const r = $$('.kv-row'); const el = r[r.length - 1]; play('row-remove', el); setTimeout(() => { curList().pop(); renderPanel(); updateCounts() }, 170) } }),
    'row-pickup': () => ({ view: 'request', prep: ensureRow, target: first('.kv-row') }),
    'row-drop': () => ({ view: 'request', prep: ensureRow, target: first('.kv-row') }),
    'scroll-bump': () => ({ target: first('#tree'), opts: { edge: 'bottom' } }),
    'menu-toggle': () => ({ real: () => toggleMenu() }),
    'dialog-open': () => ({ real: () => { closeVars(true); setTimeout(() => { openVars(); setTimeout(() => closeVars(true), 1500) }, 20) } }),
    'dialog-close': () => ({ real: () => { openVars(true); setTimeout(() => closeVars(), 450) } }),
    'fx-power-up': () => ({ target: () => (S.menuOpen ? $('#fx-switch') : $('#avatar')) }),
  }
  const val = (v) => (typeof v === 'function' ? v() : v)
  async function replay(name, variantOpts) {
    const def = FX.REG[name]
    if (!def) return
    if (!FX.state.enabled) return setNow('Effects are OFF: switch the master back on')
    const factory = REPLAY[name] || (() => ({ target: first(def.at) }))
    let r = factory()
    if (r.view) setView(r.view, true)
    if (r.real) {
      FX.state.forceNew = true // real actions also show NEW effects at Bold strength while the level is Current
      r.real()
      setTimeout(() => { FX.state.forceNew = false }, 2300)
      return
    }
    if (r.prep) r.prep()
    await sleep(30)
    r = factory() // targets are looked up again now that the view and the prep are in place
    const target = val(r.target) || first(def.at) || { x: innerWidth / 2, y: innerHeight / 2 }
    const opts = Object.assign({ force: true }, val(r.opts) || {}, variantOpts || {})
    play(name, target, opts)
    if (r.autoClose) setTimeout(() => closePalette(), 1800)
    if (r.after) setTimeout(r.after, 1300)
  }
  function buildReplay() {
    const host = $('#side-replay')
    const dsc = (n) => FX.REG[n]
    host.innerHTML =
      '<p class="notes-intro">Every effect on its own. “New” effects shown at Bold strength when the level is Current. Effects that need a real trigger (toast, theme, tab open/close, menus, dialogs, rows) run the real action.</p>' +
      GROUPS.map(
        ([title, names]) =>
          `<div class="rp-group">${title}</div>` +
          names
            .filter(dsc)
            .map((n) => {
              const v = VARIANTS[n]
              return `<div class="rp-row"><button class="rp-btn" data-rp="${n}">${esc(dsc(n).label)}<span class="tag">${dsc(n).notes.freq}</span></button>${v ? v.map((x, i) => `<button class="rp-var" data-rp="${n}" data-v="${i}">${esc(x[0])}</button>`).join('') : ''}</div>`
            })
            .join(''),
      ).join('')
    host.onclick = (e) => {
      const b = e.target.closest('[data-rp]')
      if (!b) return
      const name = b.dataset.rp
      replay(name, b.dataset.v != null ? VARIANTS[name][Number(b.dataset.v)][1] : undefined)
    }
  }
  function buildNotes() {
    const host = $('#side-notes')
    const card = (d) => `<div class="note-card"><h4>${esc(d.label)}<span class="tag">${d.group === 'current' ? 'shipped' : 'new'} · ${d.notes.freq}</span></h4><dl>
      <dt>Trigger</dt><dd>${esc(d.notes.trigger)}</dd>
      <dt>Wanderer</dt><dd>${esc(d.notes.wanderer)}</dd>
      <dt>Duelist</dt><dd>${esc(d.notes.duelist)}</dd>
      <dt>After hours</dt><dd class="fatigue">${esc(d.notes.tire)}</dd></dl></div>`
    const all = Object.values(FX.REG)
    host.innerHTML = `${(window.App && window.App.api && window.App.api.notesHeader && window.App.api.notesHeader()) || ''}<p class="notes-intro"><b>Honest summary.</b> Anything that fires on every keystroke, hover or arrow key (Typing, Search typing, Tree hover, Focus ignite, Search highlight) is the group I expect to annoy after a few hours at Go crazy, because it plays constantly, right where the eyes are, and never means anything. Bold is tolerable for most. Rare, meaningful moments (run results, power-up, theme, network error, 5xx) can stay loud. Frequency tags: constant (many times a minute), often (many times an hour), rare (a few times a day).</p>
      <details class="note-group" open><summary>Current (as shipped): ${all.filter((d) => d.group === 'current').length}</summary>${all.filter((d) => d.group === 'current').map(card).join('')}</details>
      <details class="note-group" open><summary>New: ${all.filter((d) => d.group === 'new').length}</summary>${all.filter((d) => d.group === 'new').map(card).join('')}</details>`
  }
  function wireSide() {
    $$('.side-tabs [data-side]').forEach((b) =>
      b.addEventListener('click', () => {
        $$('.side-tabs [data-side]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)))
        $$('.side-body').forEach((p) => (p.hidden = p.id !== 'side-' + b.dataset.side))
        $('#side').classList.toggle('wide', b.dataset.side === 'notes' || b.dataset.side === 'tune')
      }),
    )
    $('#side-collapse').addEventListener('click', () => { $('#side').hidden = true; $('#side-open').hidden = false })
    $('#side-open').addEventListener('click', () => { $('#side').hidden = false; $('#side-open').hidden = true })
  }

  // ------------------------------------------------------------------ boot
  function boot() {
    hydrate(document)
    FX.state.onPlay = (def, lvl, note) => setNow(`${def.label} · ${world() === 'wanderer' ? 'Wanderer' : 'Duelist'} · ${{ current: 'Current', bold: 'Bold', crazy: 'Go crazy', anime: 'Anime opening' }[lvl]}${note}`)
    FX.state.onBlocked = updateReducedNote
    renderTree()
    S.tabs = [makeTab(byId('e1')), makeTab(byId('e2'))]
    S.active = S.tabs[0].id
    renderTabs()
    renderRequest()
    renderResponse()
    renderSteps()
    renderRules()
    buildReplay()
    buildNotes()
    wireSide()
    wire()
    updateReducedNote()
    setLevel('current')
    setEnabled(true, false)
    window.App = { S, replay, setWorld, setLevel, setEnabled, openPalette, closePalette }
    window.App.api = { $, $$, esc, icon, sleep, raf, play, S, tab, ghost, toast, hydrate, markDirty, renderTree, renderResponse, renderRequest, renderPanel, renderUrlBack, renderTabs, setView, fakeResponse, ensureResp, ensureRow, world, setNow, buildReplay, buildNotes, GROUPS, REPLAY, VARIANTS, METHOD_COL, showBanner, openEndpoint, deleteEndpoint, undoDelete, startRename, renderSteps, runWorkflow, toggleMenu, toggleFolder, curList, row, first, updateHoverGlow, findEp, TREE, VARS, updateCounts, doSend }
  }
  boot()
})()
