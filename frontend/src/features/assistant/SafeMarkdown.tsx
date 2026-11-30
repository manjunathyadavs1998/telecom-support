/** Model text longer than this is clamped (§8). */
export const MARKDOWN_MAX = 8000

/**
 * Renders untrusted model text (07-ai-assistant/frontend.md §8; NFR-SEC).
 *
 * INTERIM (F6 part 1): `react-markdown` + `remark-gfm` are not installed yet (they must be installed in the Linux container,
 * CLAUDE.md Windows note, and Docker is down). Until then the text is shown as plain text: React escapes it, so no markup
 * runs, and no link, image or HTML element is produced. F6 part 2 swaps in react-markdown with `skipHtml`, the §8
 * `allowedElements` list and `unwrapDisallowed`. Never `dangerouslySetInnerHTML`.
 */
export function SafeMarkdown({ markdown }: { markdown: string }) {
  const text = markdown.length > MARKDOWN_MAX ? `${markdown.slice(0, MARKDOWN_MAX)}…` : markdown
  return <div className="whitespace-pre-wrap break-words text-foreground">{text}</div>
}
