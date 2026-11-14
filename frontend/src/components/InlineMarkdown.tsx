import { parseInlineMarkdown } from '@/lib/inlineMarkdown'

/** Renders one line of markdown as formatted text: bold, code and http(s)/mailto links.
 *  Returns a fragment (no wrapper element) so plain text stays a single text node inside
 *  its parent span — a clamped long description keeps its line-clamp, and a link never
 *  ends up nested inside the show-all toggle button (that renders with links={false}).
 *  Plain text tokens are bare text nodes; only elements get keys. */
export function InlineMarkdown({ text, links = true }: { text: string; links?: boolean }) {
  return (
    <>
      {parseInlineMarkdown(text).map((token, index) => {
        switch (token.kind) {
          case 'text':
            return token.text
          case 'bold':
            return (
              <strong key={index} className="font-semibold text-foreground">
                {token.text}
              </strong>
            )
          case 'code':
            return (
              <code key={index} className="rounded bg-muted px-1 font-mono text-[0.95em] text-foreground">
                {token.text}
              </code>
            )
          case 'link':
            if (links) {
              return (
                <a
                  key={index}
                  href={token.href!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded"
                >
                  {token.text}
                </a>
              )
            }
            return <span key={index} className="underline underline-offset-2">{token.text}</span>
        }
      })}
    </>
  )
}
