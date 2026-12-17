// Runs the corpus through (1) Postboy's own History/Example masking, (2) gitleaks 8.30.1 with its
// default rules, (3) secretlint's recommended preset, and reports hits and false alarms.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'
import { redactSharedResponseBody } from './postboy-redaction.mjs'
import { lintSource } from '@secretlint/core'
import { creator as recommend } from '@secretlint/secretlint-rule-preset-recommend'
const corpus = JSON.parse(fs.readFileSync('corpus.json', 'utf8'))
const all = [...corpus.personal.map((c, i) => ({ ...c, kind: 'personal', id: 'p' + i })), ...corpus.secret.map((c, i) => ({ ...c, kind: 'secret', id: 's' + i })), ...corpus.benign.map((c, i) => ({ ...c, kind: 'benign', id: 'b' + i }))]
// gitleaks over a folder, one file per body
fs.rmSync('bodies', { recursive: true, force: true }); fs.mkdirSync('bodies')
for (const c of all) fs.writeFileSync(`bodies/${c.id}.json`, c.body)
execFileSync('./bin/gitleaks', ['dir', 'bodies', '--report-format', 'json', '--report-path', 'gitleaks.json', '--no-banner', '--exit-code', '0', '--log-level', 'error'])
const gl = JSON.parse(fs.readFileSync('gitleaks.json', 'utf8'))
const glBy = {}; for (const f of gl) { const id = f.File.split('/').pop().replace('.json', ''); (glBy[id] ??= []).push(f.RuleID) }
const slConfig = { rules: [{ id: '@secretlint/secretlint-rule-preset-recommend', rule: recommend }] }
const rows = []
for (const c of all) {
  const masked = redactSharedResponseBody(c.body, [])
  const postboy = c.kind === 'secret' ? !masked.includes(c.needle) : masked !== c.body
  const sl = await lintSource({ source: { filePath: '/virtual/' + c.id + '.json', content: c.body, contentType: 'text' }, options: { config: slConfig, noPhysicFilePath: true } })
  const slRules = [...new Set(sl.messages.map(m => m.ruleId.replace('@secretlint/secretlint-rule-', '')))]
  const glRules = [...new Set(glBy[c.id] ?? [])]
  rows.push({ kind: c.kind, label: c.label, postboy, gitleaks: glRules, gitleaksNoGeneric: glRules.filter(r => r !== 'generic-api-key'), secretlint: slRules })
}
fs.writeFileSync('results.json', JSON.stringify(rows, null, 1))
const sec = rows.filter(r => r.kind === 'secret'), ben = rows.filter(r => r.kind === 'benign')
const hit = (r, k) => k === 'postboy' ? r.postboy : r[k].length > 0
const combo = (r) => r.postboy || r.gitleaks.length > 0
console.log('| Case | Postboy masking today | gitleaks (all rules) | secretlint recommend |\n|:--|:--|:--|:--|')
for (const r of sec) console.log(`| ${r.label} | ${r.postboy ? 'masked' : '**missed**'} | ${r.gitleaks.join(', ') || '**missed**'} | ${r.secretlint.join(', ') || '**missed**'} |`)
for (const k of ['postboy', 'gitleaks', 'gitleaksNoGeneric', 'secretlint']) console.log(`${k}: caught ${sec.filter(r => hit(r, k)).length}/${sec.length} secrets; false alarms on ${ben.filter(r => hit(r, k)).length}/${ben.length} benign bodies`)
console.log(`postboy+gitleaks: caught ${sec.filter(combo).length}/${sec.length}; false alarms ${ben.filter(combo).length}/${ben.length}`)
const fpBy = {}; for (const r of ben) for (const k of ['postboy', 'gitleaks', 'secretlint']) if (hit(r, k)) { fpBy[k + ': ' + r.label + ' ' + (k === 'postboy' ? '' : r[k].join('+'))] = (fpBy[k + ': ' + r.label + ' ' + (k === 'postboy' ? '' : r[k].join('+'))] ?? 0) + 1 }
console.log('false alarms by kind:', fpBy)
console.log('personal data:', rows.filter(r => r.kind === 'personal').map(r => `${r.label}: postboy ${r.postboy ? 'masked' : 'kept'}, gitleaks ${r.gitleaks.join('+') || 'none'}, secretlint ${r.secretlint.join('+') || 'none'}`))
console.log('postboy changed benign bodies only where:', [...new Set(ben.filter(r => r.postboy).map(r => r.label))])
