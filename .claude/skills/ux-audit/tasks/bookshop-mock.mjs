// Bookshop mock API for `/ux-audit tasks` (task-bank.md). CORS-open, no dependencies. Every request is
// appended to the log as one JSON line, so a task's success check can read what was actually sent.
//
//   node .claude/skills/ux-audit/tasks/bookshop-mock.mjs <port> <log-file>
//
// Accounts: alice@shop.test / secret (the team's), me@shop.test / mypass (a member's own), qa@shop.test / qapass.
// POST /books/:id/reserve is deliberately racy (check, 80 ms pause, then act) for the concurrency task.
// POST /__reset restores the books and clears reservations; the coordinator calls it before each tester session.
// Tokens are stateless (`tok-<account>-<random>`), so a restart doesn't sign anyone out.
import http from 'node:http'
import fs from 'node:fs'

const port = Number(process.argv[2] ?? 5199)
const logFile = process.argv[3] ?? 'bookshop-mock.log'

const accounts = { 'alice@shop.test': 'secret', 'me@shop.test': 'mypass', 'qa@shop.test': 'qapass' }
const initialBooks = [
  { id: 1, title: 'Dune Messiah', author: 'Frank Herbert', published_year: '1969' },
  { id: 2, title: 'Persuasion', author: 'Jane Austen', published_year: '1817' },
  { id: 3, title: 'Children of Dune', author: 'Frank Herbert', published_year: '1976' },
]
let nextId
let books
let reservations
function reset() {
  nextId = 4
  books = initialBooks.map((book) => ({ ...book }))
  reservations = new Map()
}
reset()

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function send(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': res.req.headers['access-control-request-headers'] ?? '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Expose-Headers': '*',
  })
  res.end(body === undefined ? '' : JSON.stringify(body))
  return status
}

function bearerUser(req) {
  const match = /^Bearer\s+tok-([a-z]+)-[a-z0-9]+$/i.exec((req.headers.authorization ?? '').trim())
  return match ? Object.keys(accounts).find((email) => email.startsWith(`${match[1]}@`)) : undefined
}

async function route(req, res, url, body) {
  if (req.method === 'OPTIONS') return send(res, 204)
  if (req.method === 'POST' && url.pathname === '/__reset') {
    reset()
    return send(res, 200, { reset: true })
  }
  const parts = url.pathname.split('/').filter(Boolean)

  if (req.method === 'POST' && url.pathname === '/login') {
    if (typeof body?.email !== 'string' || !(body.email in accounts) || accounts[body.email] !== body.password) {
      return send(res, 401, { message: 'These credentials do not match our records.' })
    }
    const token = `tok-${body.email.split('@')[0]}-${Math.random().toString(36).slice(2, 10)}`
    return send(res, 200, { data: { token, user: { email: body.email } } })
  }

  if (parts[0] !== 'books') return send(res, 404, { message: 'Not found.' })
  const id = parts[1] === undefined ? undefined : Number(parts[1])
  const book = id === undefined ? undefined : books.find((b) => b.id === id)

  if (req.method === 'GET' && id === undefined) {
    const author = url.searchParams.get('author')
    const list = author ? books.filter((b) => b.author.toLowerCase().includes(author.toLowerCase())) : books
    return send(res, 200, { data: list })
  }
  if (req.method === 'GET' && parts.length === 2) {
    return book ? send(res, 200, { data: book }) : send(res, 404, { message: 'Book not found.' })
  }
  if (!bearerUser(req)) return send(res, 401, { message: 'Unauthenticated.' })

  if (req.method === 'POST' && id === undefined) {
    const errors = {}
    if (!body?.title) errors.title = ['The title field is required.']
    if (!body?.author) errors.author = ['The author field is required.']
    if (Object.keys(errors).length) return send(res, 422, { message: Object.values(errors)[0][0], errors })
    const created = { id: nextId++, title: body.title, author: body.author, published_year: String(body.published_year ?? '') }
    books.push(created)
    return send(res, 201, { data: created })
  }
  if (req.method === 'POST' && parts[2] === 'reserve') {
    if (!book) return send(res, 404, { message: 'Book not found.' })
    const taken = reservations.has(book.id)
    await sleep(80)
    if (taken) return send(res, 409, { message: 'This book is already reserved.' })
    reservations.set(book.id, bearerUser(req))
    return send(res, 201, { data: { book_id: book.id, reserved_by: bearerUser(req) } })
  }
  if (req.method === 'DELETE' && parts.length === 2) {
    if (!book) return send(res, 404, { message: 'Book not found.' })
    books.splice(books.indexOf(book), 1)
    return send(res, 204)
  }
  return send(res, 405, { message: 'Method not allowed.' })
}

http
  .createServer((req, res) => {
    let raw = ''
    req.on('data', (chunk) => (raw += chunk))
    req.on('end', async () => {
      const url = new URL(req.url ?? '/', `http://${req.headers.host}`)
      let body
      try {
        body = raw ? JSON.parse(raw) : undefined
      } catch {
        body = undefined
      }
      let status
      try {
        status = await route(req, res, url, body)
      } catch (error) {
        status = send(res, 500, { message: String(error) })
      }
      if (req.method === 'OPTIONS' || url.pathname === '/__reset') return
      fs.appendFileSync(
        logFile,
        JSON.stringify({
          at: new Date().toISOString(),
          method: req.method,
          host: req.headers.host,
          path: url.pathname + url.search,
          authorization: req.headers.authorization ?? null,
          headers: req.headers,
          body: raw || null,
          status,
        }) + '\n',
      )
    })
  })
  .listen(port, () => console.log(`bookshop mock on :${port}, logging to ${logFile}`))
