'use strict'

// A GET with a body: the renderer's fetch refuses to send one, and the Postboy server can't reach
// local or company hosts, so the main process sends it with Node, as Postman desktop does. Only GET:
// everything else stays on the renderer's fetch. Certificates are always verified; the accept-once
// prompt in main.js covers the renderer's requests, not these.

const http = require('http')
const https = require('https')
const tls = require('tls')
const zlib = require('zlib')

const MAX_REDIRECTS = 5
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
// Written here from the bytes actually sent, or (accept-encoding) limited to what we can decode.
const OWN_HEADERS = ['content-length', 'transfer-encoding', 'connection', 'accept-encoding']
// All a redirect to another origin may carry. Any other header (X-API-Key, X-Auth-Token, a name
// only that API knows) and the body can hold the first origin's secrets.
const CROSS_ORIGIN_HEADERS = ['accept', 'accept-encoding', 'user-agent']
const CONNECT_ERROR =
  /^(ECONN|ENOTFOUND|EHOST|ENET|ETIMEDOUT|EAI_|EPROTO|EPIPE|EADDR|ERR_SSL)/
const CERTIFICATE_ERROR = /CERT|UNABLE_TO_(VERIFY|GET_ISSUER)/

// Node trusts only its bundled roots unless told otherwise; a company's own CA lives in the
// system store, which the renderer's requests already honour.
let trustedCertificates
function certificates() {
  if (trustedCertificates === undefined && typeof tls.getCACertificates === 'function') {
    trustedCertificates = [...tls.getCACertificates('default'), ...tls.getCACertificates('system')]
  }
  return trustedCertificates
}

function withoutHeaders(headers, names) {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => !names.includes(name.toLowerCase()))
  )
}

function onlyHeaders(headers, names) {
  return Object.fromEntries(
    Object.entries(headers).filter(([name]) => names.includes(name.toLowerCase()))
  )
}

function withDefault(headers, name, value) {
  const has = Object.keys(headers).some((key) => key.toLowerCase() === name.toLowerCase())
  return has ? headers : { ...headers, [name]: value }
}

function sendOnce(url, headers, body, signal) {
  return new Promise((resolve, reject) => {
    const secure = url.protocol === 'https:'
    const request = (secure ? https : http).request(
      url,
      {
        method: 'GET',
        headers: { ...headers, 'Content-Length': body.length },
        agent: false,
        signal,
        ...(secure ? { ca: certificates() } : {}),
      },
      (response) => {
        const chunks = []
        response.on('data', (chunk) => chunks.push(chunk))
        response.on('error', reject)
        response.on('end', () => resolve({ response, bytes: Buffer.concat(chunks) }))
      }
    )
    request.on('error', reject)
    request.end(body)
  })
}

function decode(bytes, encoding) {
  const decoders = {
    gzip: zlib.gunzip,
    'x-gzip': zlib.gunzip,
    deflate: zlib.inflate,
    br: zlib.brotliDecompress,
  }
  const decoder = decoders[String(encoding ?? '').trim().toLowerCase()]
  if (!decoder || bytes.length === 0) return Promise.resolve(bytes)
  return new Promise((resolve, reject) => {
    decoder(bytes, (error, decoded) => (error ? reject(error) : resolve(decoded)))
  })
}

// The same shape the proxy returns: one string per header, several Set-Cookie values on their
// own lines.
function flattenHeaders(headers) {
  return Object.fromEntries(
    Object.entries(headers).map(([name, value]) => [
      name,
      Array.isArray(value) ? value.join(name === 'set-cookie' ? '\n' : ', ') : value,
    ])
  )
}

function failure(error) {
  const code = String(error?.code ?? '')
  const message = error instanceof Error ? error.message : 'Network Error'
  if (CERTIFICATE_ERROR.test(code)) return { error: 'certificate', message }
  if (CONNECT_ERROR.test(code)) return { error: 'connect', message }
  return { error: 'failed', message }
}

/**
 * Resolves with `{ status, statusText, headers, body }`, or `{ error, message }`; never rejects.
 */
async function sendGetWithBody({ url, headers, body } = {}, signal) {
  try {
    let target = new URL(url)
    if (target.protocol !== 'http:' && target.protocol !== 'https:') {
      return { error: 'failed', message: 'The URL must be http(s)' }
    }
    if (!(body instanceof Uint8Array)) return { error: 'failed', message: 'Invalid request body' }

    let sent = withoutHeaders(headers ?? {}, OWN_HEADERS)
    sent = withDefault(sent, 'Accept', '*/*')
    sent = withDefault(sent, 'User-Agent', 'Postboy')
    sent = { ...sent, 'Accept-Encoding': 'gzip, deflate, br' }

    let payload = body
    for (let redirects = 0; ; redirects++) {
      const { response, bytes } = await sendOnce(target, sent, payload, signal)
      const location = response.headers.location
      const next = REDIRECT_STATUSES.has(response.statusCode) && location
        ? new URL(location, target)
        : null

      if (!next || (next.protocol !== 'http:' && next.protocol !== 'https:')) {
        return {
          status: response.statusCode,
          statusText: response.statusMessage ?? '',
          headers: flattenHeaders(response.headers),
          body: await decode(bytes, response.headers['content-encoding']),
        }
      }
      if (redirects === MAX_REDIRECTS) {
        return { error: 'failed', message: `More than ${MAX_REDIRECTS} redirects` }
      }
      if (next.origin !== target.origin) {
        payload = new Uint8Array()
        sent = onlyHeaders(sent, CROSS_ORIGIN_HEADERS)
      }
      // 303 See Other asks for the next page without the body, as most clients do.
      if (response.statusCode === 303) {
        payload = new Uint8Array()
        sent = withoutHeaders(sent, ['content-type'])
      }
      target = next
    }
  } catch (error) {
    return failure(error)
  }
}

module.exports = { sendGetWithBody }
