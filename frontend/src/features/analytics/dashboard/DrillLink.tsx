import { Link } from 'react-router'
import type { DrillTarget } from './drillDown'

const COUNT = new Intl.NumberFormat('en-IN')

/** A count in a chart table: a link when it drills (§3.2), plain text otherwise. */
export function DrillLink({ count, target, label }: { count: number; target: DrillTarget | null; label: string }) {
  const text = COUNT.format(count)
  if (!target) return <span className="tabular-nums">{text}</span>
  return (
    <Link
      to={target.to}
      title={target.hint}
      aria-label={`${label}: ${text} ${count === 1 ? 'case' : 'cases'}. View cases${target.hint ? `. ${target.hint}` : ''}`}
      className="font-medium tabular-nums text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {text}
    </Link>
  )
}
