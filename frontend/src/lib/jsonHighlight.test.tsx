import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { renderHighlightedJson } from './jsonHighlight'

function renderTokens(source: string) {
  return render(<>{renderHighlightedJson(source)}</>).container
}

describe('renderHighlightedJson', () => {
  it('colors keys, strings, numbers, booleans, and null distinctly', () => {
    const container = renderTokens('{"name":"Alice","age":30,"active":true,"nickname":null}')
    expect(container.querySelector('.text-foreground')).toHaveTextContent('"name":')
    expect(container.querySelector('.text-green-400')).toHaveTextContent('"Alice"')
    expect(container.querySelector('.text-blue-400')).toHaveTextContent('30')
    expect(container.querySelector('.text-yellow-400')).toHaveTextContent('true')
    expect(container.querySelector('.text-muted-foreground')).toHaveTextContent('null')
  })

  it('preserves the exact source text — tokens only add span wrappers', () => {
    const source = '{\n  "name": "Alice"\n}'
    expect(renderTokens(source).textContent).toBe(source)
  })

  it('renders malformed JSON fragments as plain text without throwing', () => {
    expect(() => renderTokens('{name: "Alice", }')).not.toThrow()
    const container = renderTokens('{name: "Alice", }')
    expect(container.querySelector('.text-green-400')).toHaveTextContent('"Alice"')
  })

  it('returns an empty render for an empty string', () => {
    expect(renderTokens('').textContent).toBe('')
  })
})
