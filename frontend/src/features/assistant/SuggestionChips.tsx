import { Skeleton } from '@/components/ui/skeleton'
import type { AssistantSuggestion } from '@/types/api'

type SuggestionChipsProps = {
  items: readonly AssistantSuggestion[] | undefined
  loading: boolean
  disabled: boolean
  onPick: (text: string) => void
}

/**
 * Starter questions (07-ai-assistant/frontend.md §3.1, §4; BUS-04.1, OQ 6): a click sends the question at once. Loading → 4
 * chip skeletons; a failed load hides the chips (the empty state still works).
 */
export function SuggestionChips({ items, loading, disabled, onPick }: SuggestionChipsProps) {
  if (loading) {
    return (
      <div className="flex flex-wrap justify-center gap-2" aria-hidden="true">
        {[0, 1, 2, 3].map((key) => (
          <Skeleton key={key} className="h-9 w-56 rounded-full" />
        ))}
      </div>
    )
  }
  if (!items || items.length === 0) return null
  return (
    <ul aria-label="Suggested questions" className="flex flex-wrap justify-center gap-2">
      {items.map((item) => (
        <li key={item.id}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(item.text)}
            className="rounded-full border border-line-strong bg-surface px-3 py-1.5 text-sm text-foreground shadow-soft-sm transition-colors hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
          >
            {item.text}
          </button>
        </li>
      ))}
    </ul>
  )
}
