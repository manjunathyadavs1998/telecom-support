import { useId, type ReactNode, type Ref } from 'react'
import { cn } from '@/lib/utils'

type PanelProps = {
  /** Section heading (h2); the section is labelled by it. */
  title?: ReactNode
  /** One line under the title. */
  description?: ReactNode
  /** Header actions (links, buttons), right-aligned. */
  actions?: ReactNode
  /** Accessible name; wins over the title (e.g. "Receipt for PAY-…"). */
  ariaLabel?: string
  /** Element id (e.g. an anchor target). */
  id?: string
  /** The heading element, for screens that move focus to it after an action (it becomes focusable, `tabIndex=-1`). */
  headingRef?: Ref<HTMLHeadingElement>
  /** Make the heading a focus target without a ref (anchor links focus it). */
  focusableHeading?: boolean
  /** A fixed heading id (when other code focuses the heading by id); default a generated one. */
  headingId?: string
  /** `inset` = the quieter surface for filter bars and read-only blocks. */
  tone?: 'default' | 'inset'
  className?: string
  children?: ReactNode
}

/**
 * A titled content section (ui-refresh.md U4): the one panel style for every screen — soft border, warm surface, small shadow,
 * eased entry. Replaces hand-written `rounded-lg border bg-white p-4` sections; semantics stay a labelled `<section>`.
 */
export function Panel({
  title,
  description,
  actions,
  ariaLabel,
  id,
  headingRef,
  focusableHeading = false,
  headingId: fixedHeadingId,
  tone = 'default',
  className,
  children,
}: PanelProps) {
  const generatedId = useId()
  const headingId = fixedHeadingId ?? generatedId
  return (
    <section
      id={id}
      aria-labelledby={title && !ariaLabel ? headingId : undefined}
      aria-label={ariaLabel}
      className={cn(
        'enter-soft flex flex-col gap-4 rounded-xl border border-line p-4 md:p-6',
        tone === 'inset' ? 'bg-surface-2' : 'bg-surface shadow-soft-sm',
        className,
      )}
    >
      {title || actions ? (
        <div className="flex flex-wrap items-start justify-between gap-2">
          {title ? (
            <div className="flex flex-col gap-0.5">
              <h2
                id={headingId}
                ref={headingRef}
                tabIndex={headingRef || focusableHeading ? -1 : undefined}
                className="rounded-sm text-lg font-semibold tracking-tight text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {title}
              </h2>
              {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
            </div>
          ) : null}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}
