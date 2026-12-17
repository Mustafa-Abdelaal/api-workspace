// Builds a labelled corpus of API response bodies. Every "secret" is random and fake, made in the
// shape of a real credential; nothing here is a live key. Seeded so reruns give the same corpus.
import fs from 'node:fs'
let seed = 20261217
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)
const pick = (chars, n) => Array.from({ length: n }, () => chars[Math.floor(rnd() * chars.length)]).join('')
const AZ09 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', an = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', hex = '0123456789abcdef'
const b64u = (s) => Buffer.from(s).toString('base64url')
const jwt = () => `${b64u('{"alg":"HS256","typ":"JWT"}')}.${b64u(JSON.stringify({ sub: pick('0123456789', 6), exp: 1798000000, scope: 'read write' }))}.${pick(an + '-_', 43)}`
const uuid = () => `${pick(hex, 8)}-${pick(hex, 4)}-4${pick(hex, 3)}-a${pick(hex, 3)}-${pick(hex, 12)}`
const pem = fs.readFileSync('fake_rsa.pem', 'utf8')
const s = {
  aws_id: 'ASIA' + pick(AZ09, 16), aws_secret: pick(an + '/+', 40), aws_session: 'FwoGZXIvYXdzE' + pick(an, 120),
  ghp: 'ghp_' + pick(an, 36), stripe: 'sk_live_' + pick(an, 24), slack: 'xoxb-' + pick('0123456789', 12) + '-' + pick('0123456789', 13) + '-' + pick(an, 24),
  jwt: jwt(), generic: pick(an, 32), opaque: pick(an, 40), pg: `postgres://app:${pick(an, 18)}@db.internal.example:5432/prod`,
  hook: `https://hooks.slack.com/services/T${pick(AZ09, 8)}/B${pick(AZ09, 10)}/${pick(an, 24)}`, sendgrid: 'SG.' + pick(an, 22) + '.' + pick(an, 43),
  openai: 'sk-proj-' + pick(an + '-_', 74) + 'T3BlbkFJ' + pick(an + '-_', 74),
}
const secret = [
  ['access_token field (control)', { token_type: 'Bearer', access_token: s.opaque, expires_in: 3600 }, s.opaque],
  ['refreshToken camelCase (control)', { refreshToken: s.generic }, s.generic],
  ['AWS STS: AccessKeyId', { Credentials: { AccessKeyId: s.aws_id, Expiration: '2026-12-17T14:00:00Z' } }, s.aws_id],
  ['AWS STS: SecretAccessKey', { Credentials: { SecretAccessKey: s.aws_secret } }, s.aws_secret],
  ['AWS STS: SessionToken', { Credentials: { SessionToken: s.aws_session } }, s.aws_session],
  ['JWT under "jwt"', { data: { jwt: s.jwt } }, s.jwt],
  ['GitHub PAT under "key"', { key: s.ghp, title: 'deploy' }, s.ghp],
  ['Stripe live key under "secret_key"', { account: { secret_key: s.stripe } }, s.stripe],
  ['Slack bot token under "value"', { name: 'SLACK', value: s.slack }, s.slack],
  ['Slack webhook URL', { webhook_url: s.hook }, s.hook],
  ['DB URL with password', { database_url: s.pg }, s.pg],
  ['RSA private key under "private_key"', { private_key: pem }, pem.split('\n')[1]],
  ['SendGrid key under "credential"', { credential: s.sendgrid }, s.sendgrid],
  ['OpenAI key in "config.llm"', { config: { llm: s.openai } }, s.openai],
  ['Opaque token under "sid"', { sid: s.generic }, s.generic],
  ['Bearer token the response returns in a headers object', { headers: { Authorization: 'Bearer ' + s.opaque } }, s.opaque],
  ['token= in a plain-text body', `ok\ntoken=${s.opaque}\n`, s.opaque],
]
// Benign: what ordinary API responses are full of.
const benign = []
for (let i = 0; i < 40; i++) benign.push(['uuids and timestamps', { id: uuid(), order_id: uuid(), created_at: '2026-12-1' + (i % 10) + 'T10:00:00Z', status: 'paid' }])
for (let i = 0; i < 30; i++) benign.push(['commit and etag hashes', { sha: pick(hex, 40), tree: { sha: pick(hex, 40) }, etag: `"${pick(hex, 32)}"` }])
for (let i = 0; i < 30; i++) benign.push(['pagination cursors', { items: [], next_page_token: b64u(JSON.stringify({ o: i * 50, k: uuid() })), cursor: pick(an, 24) }])
for (let i = 0; i < 20; i++) benign.push(['csrf and request ids', { csrf_token: pick(an, 40), request_id: 'req_' + pick(an, 14), trace_id: pick(hex, 32) }])
for (let i = 0; i < 20; i++) benign.push(['tiny base64 image', { avatar: 'data:image/png;base64,' + Buffer.from(pick(an, 90)).toString('base64') }])
for (let i = 0; i < 20; i++) benign.push(['public ids and keys', { publishable_key: 'pk_test_' + pick(an, 24), client_id: pick('0123456789', 12) + '.apps.example.com', key: 'user-' + i }])
for (let i = 0; i < 20; i++) benign.push(['prose', { title: 'Weekly report ' + i, body: 'The quick brown fox jumps over the lazy dog. Tokens are issued by the auth service and keys rotate monthly.' }])
for (let i = 0; i < 20; i++) benign.push(['already masked or templated', { access_token: '[redacted]', api_key: '{{apiKey}}', password: '********' }])
const personal = [
  ['email and phone', { customer: { email: 'mona.k@example.com', phone: '+20 100 555 0199' } }],
  ['card number (Luhn-valid test card)', { payment: { card_number: '4111 1111 1111 1111', exp: '12/29' } }],
  ['national id style number', { patient: { national_id: '29001011234567', dob: '1990-01-01' } }],
]
const out = { personal: personal.map(([label, body]) => ({ label, body: JSON.stringify(body, null, 2) })), secret: secret.map(([label, body, needle]) => ({ label, body: typeof body === 'string' ? body : JSON.stringify(body, null, 2), needle })), benign: benign.map(([label, body]) => ({ label, body: JSON.stringify(body, null, 2) })) }
fs.writeFileSync('corpus.json', JSON.stringify(out, null, 1))
console.log('secret', out.secret.length, 'benign', out.benign.length)
