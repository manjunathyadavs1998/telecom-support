import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

/** Model text longer than this is clamped (§8). */
const MARKDOWN_MAX = 8000

/**
 * The only elements model text may produce (07-ai-assistant/frontend.md §8). No `a` and no `img`: links and images are
 * unwrapped to their text, so navigation happens only through the structured answer links (§3.2).
 */
const ALLOWED_ELEMENTS = [
  'p', 'strong', 'em', 'ul', 'ol', 'li', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'code', 'pre', 'blockquote', 'h3', 'h4', 'br', 'hr',
]

/** Tokens only (ui-refresh.md); headings start at h3 because the page and turn headings use h1–h3. */
const COMPONENTS: Components = {
  p: ({ node: _node, ...props }) => <p className="leading-relaxed" {...props} />,
  ul: ({ node: _node, ...props }) => <ul className="list-disc space-y-1 pl-5" {...props} />,
  ol: ({ node: _node, ...props }) => <ol className="list-decimal space-y-1 pl-5" {...props} />,
  h3: ({ node: _node, children, ...props }) => (
    <h4 className="font-semibold text-foreground" {...props}>
      {children}
    </h4>
  ),
  h4: ({ node: _node, children, ...props }) => (
    <h5 className="font-semibold text-foreground" {...props}>
      {children}
    </h5>
  ),
  table: ({ node: _node, ...props }) => (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm" {...props} />
    </div>
  ),
  th: ({ node: _node, ...props }) => <th className="border-b border-line-strong px-2 py-1 text-left font-medium" {...props} />,
  td: ({ node: _node, ...props }) => <td className="border-b border-line px-2 py-1 tabular-nums" {...props} />,
  code: ({ node: _node, ...props }) => <code className="rounded bg-surface-2 px-1 font-mono text-[0.9em]" {...props} />,
  pre: ({ node: _node, ...props }) => <pre className="overflow-x-auto rounded-lg bg-surface-2 p-3" {...props} />,
  blockquote: ({ node: _node, ...props }) => <blockquote className="border-l-2 border-line-strong pl-3 text-muted-foreground" {...props} />,
}

/**
 * Renders untrusted model text (07-ai-assistant/frontend.md §8; NFR-SEC): CommonMark + GFM tables, raw HTML skipped
 * (`skipHtml`, no `rehype-raw`), only `ALLOWED_ELEMENTS` (others unwrapped to their text), clamped to 8000 chars. Never
 * `dangerouslySetInnerHTML`.
 */
export function SafeMarkdown({ markdown }: { markdown: string }) {
  const text = markdown.length > MARKDOWN_MAX ? `${markdown.slice(0, MARKDOWN_MAX)}…` : markdown
  return (
    <div className="flex flex-col gap-2 break-words text-foreground">
      <Markdown remarkPlugins={[remarkGfm]} skipHtml allowedElements={ALLOWED_ELEMENTS} unwrapDisallowed components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  )
}
