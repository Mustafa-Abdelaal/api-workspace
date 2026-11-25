import { describe, expect, it } from 'vitest'
import { buildSyncSnippets } from './syncSenderSnippets'

const URL = 'http://localhost:8000/api/integrations/pms/sync'

const snippets = buildSyncSnippets(URL)

describe('buildSyncSnippets', () => {
  it('returns the six snippets in tab order with their labels', () => {
    expect(snippets.map((snippet) => snippet.id)).toEqual(['curl', 'node', 'python', 'go', 'github', 'azure'])
    expect(snippets.map((snippet) => snippet.label)).toEqual([
      'cURL',
      'Node',
      'Python',
      'Go',
      'GitHub Actions',
      'Azure Pipelines',
    ])
  })

  it('gives every snippet the push URL and the environment, file and reply fields it needs', () => {
    for (const snippet of snippets) {
      expect(snippet.code).toContain(URL)
      expect(snippet.code).toContain('POSTBOY_SYNC_CODE')
      expect(snippet.code).toContain('POSTBOY_ENVIRONMENT')
      expect(snippet.code).toContain('POSTBOY_SPEC_FILE')
      expect(snippet.code).toContain('openapi.json')
      expect(snippet.code).toContain('dry_run')
      expect(snippet.code).toContain('would_be_refused')
      expect(snippet.code).not.toContain('pbi_')
      expect(snippet.code).not.toContain('pbu_')
    }
  })

  it('puts the dry run before the real push in the cURL script and exits 1 on failure', () => {
    const curl = snippets.find((snippet) => snippet.id === 'curl')!.code
    expect(curl.indexOf('push true')).toBeGreaterThan(-1)
    expect(curl.indexOf('push true')).toBeLessThan(curl.indexOf('push false'))
    expect(curl).toContain('exit 1')
  })

  it('wraps the cURL script in a GitHub Actions step that reads the secret', () => {
    const github = snippets.find((snippet) => snippet.id === 'github')!.code
    expect(github).toContain('${{ secrets.POSTBOY_SYNC_CODE }}')
    expect(github).toContain('name: Push the API contract to Postboy')
    expect(github).toContain('run: |')
    // The wrapped body is the same script, not a second copy that could drift.
    expect(github).toContain('    status=$(push true)')
  })

  it('wraps the cURL script in an Azure Pipelines step that maps the secret', () => {
    const azure = snippets.find((snippet) => snippet.id === 'azure')!.code
    expect(azure).toContain('$(POSTBOY_SYNC_CODE)')
    expect(azure).toContain('displayName: Push the API contract to Postboy')
    expect(azure).toContain('- script: |')
    expect(azure).toContain('    status=$(push true)')
  })
})
