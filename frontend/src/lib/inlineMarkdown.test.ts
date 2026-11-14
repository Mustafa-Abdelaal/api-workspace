import { describe, expect, it } from 'vitest'
import { parseInlineMarkdown } from './inlineMarkdown'

describe('parseInlineMarkdown', () => {
  it('bold', () => {
    expect(parseInlineMarkdown('**Public** books')).toEqual([
      { kind: 'bold', text: 'Public' },
      { kind: 'text', text: ' books' },
    ])
  })

  it('code and link', () => {
    expect(
      parseInlineMarkdown('Use `GET /books` or [docs](https://x.test/a)'),
    ).toEqual([
      { kind: 'text', text: 'Use ' },
      { kind: 'code', text: 'GET /books' },
      { kind: 'text', text: ' or ' },
      { kind: 'link', text: 'docs', href: 'https://x.test/a' },
    ])
  })

  it('unsafe link stays literal', () => {
    expect(parseInlineMarkdown('[x](javascript:alert(1))')).toEqual([
      { kind: 'text', text: '[x](javascript:alert(1))' },
    ])
  })

  it('unclosed or plain text', () => {
    expect(parseInlineMarkdown('a **b')).toEqual([{ kind: 'text', text: 'a **b' }])
    expect(parseInlineMarkdown('snake_case_name *x*')).toEqual([
      { kind: 'text', text: 'snake_case_name *x*' },
    ])
    expect(parseInlineMarkdown('')).toEqual([])
  })
})
