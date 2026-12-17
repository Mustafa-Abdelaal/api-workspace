import type { Environment } from '@/types/variable'

export type SyncSnippetId ='curl' | 'node' | 'python' | 'go' | 'github' | 'azure'

export interface SyncSnippet {
  id: SyncSnippetId
  /** The tab label, e.g. "cURL". */
  label: string
  /** The language of `code`, for a viewer or a fenced block. */
  language: string
  /** The ready-to-run script the Copy button copies. */
  code: string
}

/** The environment the two CI scripts name: `production`, else a `prod…` one, else the first. Never
 *  a `local` one (the project code gets a 422 for it) or a name holding `$` (GitHub and Azure expand
 *  `${{ … }}` and `$(…)` in the YAML, which could send a pipeline secret). */
export function pickCiEnvironmentName(environments: Pick<Environment, 'name' | 'is_local'>[] | undefined): string {
  const names = (environments ?? [])
    .filter((environment) => !environment.is_local && !environment.name.includes('$'))
    .map((environment) => environment.name)
  return (
    names.find((name) => name === 'production') ??
    names.find((name) => name.toLowerCase().startsWith('prod')) ??
    names[0] ??
    'production'
  )
}

/** Indents every non-empty line by `spaces`, to nest the cURL script inside a CI step's `run: |`. */
function indentBlock(code: string, spaces: number): string {
  const pad = ' '.repeat(spaces)
  return code
    .split('\n')
    .map((line) => (line === '' ? '' : pad + line))
    .join('\n')
}

/**
 * The scripts the Integrations tab offers for pushing an OpenAPI contract (SYNC-SENDER-KIT).
 *
 * Every script reads the OpenAPI file named by `POSTBOY_SPEC_FILE` (default `openapi.json`),
 * sends a dry run first, stops when the reply's `would_be_refused` is true, then sends the real
 * push with `dry_run: false`. The code itself is never written into a script: it is read from
 * `POSTBOY_SYNC_CODE`, and `POSTBOY_ENVIRONMENT` names the environment (unset or empty means the
 * Manual push). A non-2xx reply — 401, 403, 409, 413, 422 included — prints the status and body
 * and exits 1. Wire contract: `docs/source-sync.md` §4.
 * The two CI steps set the variable themselves, to `ciEnvironment`.
 */
export function buildSyncSnippets(url: string, ciEnvironment = 'production'): SyncSnippet[] {
  const curl = buildCurl(url)
  return [
    { id: 'curl', label: 'cURL', language: 'shell', code: curl },
    { id: 'node', label: 'Node', language: 'javascript', code: buildNode(url) },
    { id: 'python', label: 'Python', language: 'python', code: buildPython(url) },
    { id: 'go', label: 'Go', language: 'go', code: buildGo(url) },
    { id: 'github', label: 'GitHub Actions', language: 'yaml', code: buildGithubActions(curl, ciEnvironment) },
    { id: 'azure', label: 'Azure Pipelines', language: 'yaml', code: buildAzurePipelines(curl, ciEnvironment) },
  ]
}

/** cURL + jq; the two CI tabs wrap this same script, so all six behave the same. */
function buildCurl(url: string): string {
  return `#!/usr/bin/env sh
# Pushes the OpenAPI document named by POSTBOY_SPEC_FILE (default openapi.json).
set -eu
: "\${POSTBOY_SYNC_CODE:?Set POSTBOY_SYNC_CODE to this integration's project code.}"
SPEC_FILE="\${POSTBOY_SPEC_FILE:-openapi.json}"
ENVIRONMENT="\${POSTBOY_ENVIRONMENT:-}"
response=$(mktemp)
body=$(mktemp)
trap 'rm -f "$response" "$body"' EXIT

payload() {
  jq -n --argjson dry_run "$1" --slurpfile spec "$SPEC_FILE" --arg environment "$ENVIRONMENT" \\
    '{dry_run: $dry_run, environment: ($environment | if . == "" then null else . end), spec: $spec[0]}'
}

push() {
  payload "$1" > "$body"
  curl -sS -o "$response" -w '%{http_code}' -X PUT '${url}' \\
    -H "Authorization: Bearer $POSTBOY_SYNC_CODE" \\
    -H 'Content-Type: application/json' \\
    -H 'Accept: application/json' \\
    --data-binary @"$body"
}

status=$(push true)
if [ "\${status#2}" = "$status" ]; then
  echo "Dry run failed with HTTP $status:" >&2
  cat "$response" >&2
  exit 1
fi
if [ "$(jq -r '.data.would_be_refused' "$response")" = "true" ]; then
  echo 'This push would delete endpoints, so nothing was applied:' >&2
  jq -c '.data.deleted' "$response" >&2
  exit 1
fi

status=$(push false)
if [ "\${status#2}" = "$status" ]; then
  echo "Push failed with HTTP $status:" >&2
  cat "$response" >&2
  exit 1
fi
jq -c '.data.summary' "$response"`
}

/** Node 18+ built-ins only: `fetch` and `fs`. */
function buildNode(url: string): string {
  return `#!/usr/bin/env node
// Pushes the OpenAPI document named by POSTBOY_SPEC_FILE (default openapi.json). Save as push.cjs.
const fs = require('node:fs')

const url = ${JSON.stringify(url)}
const specFile = process.env.POSTBOY_SPEC_FILE || 'openapi.json'
const syncCode = process.env.POSTBOY_SYNC_CODE
const environment = process.env.POSTBOY_ENVIRONMENT || null

if (!syncCode) {
  console.error('POSTBOY_SYNC_CODE is required')
  process.exit(1)
}

const spec = JSON.parse(fs.readFileSync(specFile, 'utf8'))

async function push(dryRun) {
  const reply = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: 'Bearer ' + syncCode,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ dry_run: dryRun, environment, spec }),
  })
  const text = await reply.text()
  if (!reply.ok) {
    console.error('Push failed with HTTP ' + reply.status + ':')
    console.error(text)
    process.exit(1)
  }
  return JSON.parse(text).data
}

async function main() {
  const dryRun = await push(true)
  if (dryRun.would_be_refused) {
    console.error('This push would delete endpoints, so nothing was applied:')
    console.error(JSON.stringify(dryRun.deleted))
    process.exit(1)
  }
  console.log(JSON.stringify((await push(false)).summary))
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})`
}

/** Python 3 standard library only: `urllib.request` and `json`. */
function buildPython(url: string): string {
  return `#!/usr/bin/env python3
# Pushes the OpenAPI document named by POSTBOY_SPEC_FILE (default openapi.json).
import json
import os
import sys
import urllib.error
import urllib.request

URL = ${JSON.stringify(url)}
SPEC_FILE = os.environ.get('POSTBOY_SPEC_FILE') or 'openapi.json'
SYNC_CODE = os.environ.get('POSTBOY_SYNC_CODE')
ENVIRONMENT = os.environ.get('POSTBOY_ENVIRONMENT') or None

if not SYNC_CODE:
    sys.exit('POSTBOY_SYNC_CODE is required')

with open(SPEC_FILE, encoding='utf-8') as handle:
    SPEC = json.load(handle)


def push(dry_run):
    body = json.dumps({'dry_run': dry_run, 'environment': ENVIRONMENT, 'spec': SPEC}).encode('utf-8')
    request = urllib.request.Request(
        URL,
        data=body,
        method='PUT',
        headers={
            'Authorization': f'Bearer {SYNC_CODE}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        },
    )
    try:
        with urllib.request.urlopen(request) as reply:
            return json.load(reply)['data']
    except urllib.error.HTTPError as error:
        print(f'Push failed with HTTP {error.code}:', file=sys.stderr)
        print(error.read().decode('utf-8'), file=sys.stderr)
        sys.exit(1)


dry_run = push(True)
if dry_run.get('would_be_refused'):
    print('This push would delete endpoints, so nothing was applied:', file=sys.stderr)
    print(json.dumps(dry_run.get('deleted')), file=sys.stderr)
    sys.exit(1)

print(json.dumps(push(False).get('summary')))`
}

/** Go standard library only. */
function buildGo(url: string): string {
  return `// Pushes the OpenAPI document named by POSTBOY_SPEC_FILE (default openapi.json).
package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
)

const url = ${JSON.stringify(url)}

func main() {
	specFile := os.Getenv("POSTBOY_SPEC_FILE")
	if specFile == "" {
		specFile = "openapi.json"
	}
	syncCode := os.Getenv("POSTBOY_SYNC_CODE")
	if syncCode == "" {
		fmt.Fprintln(os.Stderr, "POSTBOY_SYNC_CODE is required")
		os.Exit(1)
	}
	raw, err := os.ReadFile(specFile)
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	var spec any
	if err := json.Unmarshal(raw, &spec); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	var environment any
	if name := os.Getenv("POSTBOY_ENVIRONMENT"); name != "" {
		environment = name
	}

	push := func(dryRun bool) map[string]any {
		body, err := json.Marshal(map[string]any{"dry_run": dryRun, "environment": environment, "spec": spec})
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		request, err := http.NewRequest(http.MethodPut, url, bytes.NewReader(body))
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		request.Header.Set("Authorization", "Bearer "+syncCode)
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("Accept", "application/json")
		reply, err := http.DefaultClient.Do(request)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		defer reply.Body.Close()
		payload, err := io.ReadAll(reply.Body)
		if err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		if reply.StatusCode < 200 || reply.StatusCode > 299 {
			fmt.Fprintf(os.Stderr, "Push failed with HTTP %d:\\n%s\\n", reply.StatusCode, payload)
			os.Exit(1)
		}
		var parsed struct {
			Data map[string]any \`json:"data"\`
		}
		if err := json.Unmarshal(payload, &parsed); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return parsed.Data
	}

	dryRun := push(true)
	if refused, _ := dryRun["would_be_refused"].(bool); refused {
		deleted, _ := json.Marshal(dryRun["deleted"])
		fmt.Fprintf(os.Stderr, "This push would delete endpoints, so nothing was applied:\\n%s\\n", deleted)
		os.Exit(1)
	}

	summary, err := json.Marshal(push(false)["summary"])
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(string(summary))
}`
}

function buildGithubActions(curl: string, environment: string): string {
  return `- name: Push the API contract to Postboy
  env:
    POSTBOY_SYNC_CODE: \${{ secrets.POSTBOY_SYNC_CODE }}
    POSTBOY_ENVIRONMENT: ${JSON.stringify(environment)}
  run: |
${indentBlock(curl, 4)}`
}

function buildAzurePipelines(curl: string, environment: string): string {
  return `- script: |
${indentBlock(curl, 4)}
  displayName: Push the API contract to Postboy
  env:
    POSTBOY_SYNC_CODE: $(POSTBOY_SYNC_CODE)
    POSTBOY_ENVIRONMENT: ${JSON.stringify(environment)}`
}
