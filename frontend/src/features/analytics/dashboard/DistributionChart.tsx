import type { ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { statusLabel } from '@/components/data/statusLabel'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { CaseDistribution, DistributionCell, ReportCategory, Severity } from '@/types/api'
import { isInactiveCategory } from '../shared/categoryName'
import { REPORT_SEVERITIES } from '../shared/useReportParams'
import { ChartPanel } from './ChartPanel'
import type { DrillSource, DrillTarget } from './drillDown'
import { DrillLink } from './DrillLink'

type DistributionChartProps = {
  distribution: CaseDistribution | undefined
  categories: readonly ReportCategory[]
  state?: ReactNode
  drill: (source: Extract<DrillSource, { kind: 'cell' }>) => DrillTarget | null
}

/** Sequential ramp, one hue, LOW → CRITICAL (§4 chart tokens). */
const SEQ: Record<Severity, string> = {
  LOW: 'var(--chart-seq-1)',
  MEDIUM: 'var(--chart-seq-2)',
  HIGH: 'var(--chart-seq-3)',
  CRITICAL: 'var(--chart-seq-4)',
}

type Leaf = { code: string; name: string; inactive: boolean; bySeverity: Record<Severity, number>; created: number; openNow: number }
type Group = { code: string; name: string; leaves: Leaf[]; bySeverity: Record<Severity, number>; created: number; openNow: number }

const zero = (): Record<Severity, number> => ({ LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 0 })

/** A3 cells → top-level groups of leaves, in A3 order (A4 order, inactive last). */
function groups(cells: readonly DistributionCell[], categories: readonly ReportCategory[]): Group[] {
  const byTop = new Map<string, Group>()
  for (const cell of cells) {
    let group = byTop.get(cell.topCategoryCode)
    if (!group) {
      group = { code: cell.topCategoryCode, name: cell.topCategoryName, leaves: [], bySeverity: zero(), created: 0, openNow: 0 }
      byTop.set(cell.topCategoryCode, group)
    }
    let leaf = group.leaves.find((l) => l.code === cell.categoryCode)
    if (!leaf) {
      leaf = { code: cell.categoryCode, name: cell.categoryName, inactive: isInactiveCategory(categories, cell.categoryCode), bySeverity: zero(), created: 0, openNow: 0 }
      group.leaves.push(leaf)
    }
    const created = Number(cell.created)
    const open = Number(cell.openNow)
    leaf.bySeverity[cell.severity] += created
    leaf.created += created
    leaf.openNow += open
    group.bySeverity[cell.severity] += created
    group.created += created
    group.openNow += open
  }
  for (const group of byTop.values()) group.leaves.sort((a, b) => Number(a.inactive) - Number(b.inactive))
  return [...byTop.values()]
}

/**
 * Cases by category and severity (05-business/frontend.md §3.1 Distribution; BUS-02.1/02.3): horizontal stacked bars per
 * top-level category, LOW → CRITICAL on a single-hue ramp, and a leaf × severity table with drill-down links. Codes, names and
 * counts only (A3 has no customer data). Bar clicks drill for pointer users; keyboard users use the table links.
 */
export function DistributionChart({ distribution, categories, state, drill }: DistributionChartProps) {
  const navigate = useNavigate()
  const tops = distribution ? groups(distribution.cells, categories) : []
  const severities = REPORT_SEVERITIES
  const data = tops.map((g) => ({ code: g.code, name: g.name, ...g.bySeverity }))
  const biggest = tops.reduce<Group | undefined>((best, g) => (g.created > (best?.created ?? 0) ? g : best), undefined)
  const total = Number(distribution?.totalCreated ?? 0)
  const summary = distribution
    ? `${total} ${total === 1 ? 'case' : 'cases'} created${biggest ? `; most in ${biggest.name}: ${biggest.created}` : ''}.`
    : ''
  const openTotal = tops.reduce((n, g) => n + g.openNow, 0)

  const table = distribution ? (
    <div className="overflow-x-auto">
      <Table>
        <TableCaption className="sr-only">Cases created by category and severity</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col">Category</TableHead>
            {severities.map((s) => (
              <TableHead key={s} scope="col" className="text-right">
                {statusLabel({ kind: 'severity', value: s })}
              </TableHead>
            ))}
            <TableHead scope="col" className="text-right">Total created</TableHead>
            <TableHead scope="col" className="text-right">Open now</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {tops.flatMap((g) => [
            <TableRow key={g.code} className="bg-surface-2">
              <TableHead scope="row">All of {g.name}</TableHead>
              {severities.map((s) => (
                <TableCell key={s} className="text-right tabular-nums">{g.bySeverity[s]}</TableCell>
              ))}
              <TableCell className="text-right">
                <DrillLink count={g.created} target={drill({ kind: 'cell', category: g.code, open: false, inactive: g.leaves.every((l) => l.inactive), count: g.created })} label={`${g.name}, created`} />
              </TableCell>
              <TableCell className="text-right">
                <DrillLink count={g.openNow} target={drill({ kind: 'cell', category: g.code, open: true, inactive: g.leaves.every((l) => l.inactive), count: g.openNow })} label={`${g.name}, open now`} />
              </TableCell>
            </TableRow>,
            ...g.leaves
              .filter((leaf) => leaf.code !== g.code || g.leaves.length > 1)
              .map((leaf) => (
                <TableRow key={`${g.code}-${leaf.code}`}>
                  <TableHead scope="row" className="pl-6 font-normal">
                    {g.name} › {leaf.name}
                    {leaf.inactive ? ' (inactive)' : ''}
                  </TableHead>
                  {severities.map((s) => (
                    <TableCell key={s} className="text-right">
                      <DrillLink
                        count={leaf.bySeverity[s]}
                        target={drill({ kind: 'cell', category: leaf.code, severity: s, open: false, inactive: leaf.inactive, count: leaf.bySeverity[s] })}
                        label={`${leaf.name}, ${statusLabel({ kind: 'severity', value: s })}`}
                      />
                    </TableCell>
                  ))}
                  <TableCell className="text-right">
                    <DrillLink count={leaf.created} target={drill({ kind: 'cell', category: leaf.code, open: false, inactive: leaf.inactive, count: leaf.created })} label={`${leaf.name}, created`} />
                  </TableCell>
                  <TableCell className="text-right">
                    <DrillLink count={leaf.openNow} target={drill({ kind: 'cell', category: leaf.code, open: true, inactive: leaf.inactive, count: leaf.openNow })} label={`${leaf.name}, open now`} />
                  </TableCell>
                </TableRow>
              )),
          ])}
        </TableBody>
        <tfoot className="border-t border-line font-medium">
          <TableRow>
            <TableHead scope="row">Total</TableHead>
            {severities.map((s) => (
              <TableCell key={s} className="text-right tabular-nums">
                {tops.reduce((n, g) => n + g.bySeverity[s], 0)}
              </TableCell>
            ))}
            <TableCell className="text-right font-semibold tabular-nums">{total}</TableCell>
            <TableCell className="text-right tabular-nums">{openTotal}</TableCell>
          </TableRow>
        </tfoot>
      </Table>
    </div>
  ) : null

  return (
    <ChartPanel
      title="Cases by category and severity"
      summary={summary}
      state={state}
      table={table}
      chart={
        <ResponsiveContainer width="100%" height="100%">
          <BarChart accessibilityLayer={false} data={data} layout="vertical" margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
            <CartesianGrid stroke="var(--chart-grid)" horizontal={false} />
            <XAxis type="number" allowDecimals={false} stroke="var(--chart-axis)" fontSize={12} tick={{ fill: 'var(--muted-foreground)' }} />
            <YAxis type="category" dataKey="name" width={150} stroke="var(--chart-axis)" fontSize={12} tick={{ fill: 'var(--muted-foreground)' }} tickLine={false} />
            <Tooltip cursor={{ fill: 'var(--surface-hover)' }} />
            <Legend verticalAlign="top" height={28} />
            {severities.map((s, i) => (
              <Bar
                key={s}
                dataKey={s}
                name={statusLabel({ kind: 'severity', value: s })}
                stackId="severity"
                fill={SEQ[s]}
                stroke="var(--surface)"
                strokeWidth={2}
                radius={i === severities.length - 1 ? [0, 4, 4, 0] : 0}
                isAnimationActive={false}
                cursor="pointer"
                onClick={(entry: { payload?: { code?: string } }) => {
                  const group = tops.find((g) => g.code === entry.payload?.code)
                  if (!group) return
                  const target = drill({ kind: 'cell', category: group.code, severity: s, open: false, inactive: group.leaves.every((l) => l.inactive), count: group.bySeverity[s] })
                  if (target) void navigate(target.to)
                }}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      }
    />
  )
}
