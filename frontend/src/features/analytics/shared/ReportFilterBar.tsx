import { X } from 'lucide-react'
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { statusLabel } from '@/components/data/statusLabel'
import { Panel } from '@/components/layout/Panel'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { caseTypeText } from '@/lib/outboundText'
import { METRICS, metricWhichText, periodLabel } from '@/lib/reportText'
import type { CaseMetric, CaseStatus, CaseType, ReportCategory, Severity } from '@/types/api'
import { categoryName } from './categoryName'
import { PeriodPicker } from './PeriodPicker'
import {
  CASE_TYPES,
  emptyFilters,
  REPORT_SEVERITIES,
  REPORT_STATUSES,
  type ReportFilterValues,
  type ReportKind,
  type ReportParams,
} from './useReportParams'

const ANY = 'any'

type ReportFilterBarProps = {
  kind: ReportKind
  params: ReportParams
  setFilters: (filters: ReportFilterValues) => void
  categories: readonly ReportCategory[]
  /** Extra chip text for a drill-down arrival (§3.3 "From the dashboard: Overdue"). */
  metricChipPrefix?: string
  /** Rendered next to the period picker (e.g. the dashboard's Refresh). */
  actions?: ReactNode
}

function current(p: ReportParams): ReportFilterValues {
  const { page: _page, ...filters } = p
  return filters
}

/**
 * Report filters (05-business/frontend.md §3.1 Filters, §3.3; BUS-01.3, BUS-03.1, XC-04): the period applies on its own; the rest
 * apply together with [Apply]; applied filters show as removable chips; [Clear all] resets to the page's default period.
 */
export function ReportFilterBar({ kind, params, setFilters, categories, metricChipPrefix, actions }: ReportFilterBarProps) {
  const id = useId()
  const [severity, setSeverity] = useState<readonly Severity[]>(params.severity)
  const [status, setStatus] = useState<readonly CaseStatus[]>(params.status)
  const [category, setCategory] = useState(params.category ?? ANY)
  const [caseType, setCaseType] = useState<string>(params.caseType ?? ANY)
  const [metric, setMetric] = useState<string>(params.metric && params.metric !== 'CREATED' ? params.metric : ANY)

  // Keep the drafts in step when the URL changes elsewhere (chips, drill-down links, Back).
  const [synced, setSynced] = useState(params)
  if (synced !== params) {
    setSynced(params)
    setSeverity(params.severity)
    setStatus(params.status)
    setCategory(params.category ?? ANY)
    setCaseType(params.caseType ?? ANY)
    setMetric(params.metric && params.metric !== 'CREATED' ? params.metric : ANY)
  }

  const base = current(params)
  const apply = (event: FormEvent) => {
    event.preventDefault()
    setFilters({
      ...base,
      severity,
      status: kind === 'audit' ? status : [],
      category: category === ANY ? undefined : category,
      caseType: caseType === ANY ? undefined : (caseType as CaseType),
      metric: kind === 'audit' && metric !== ANY ? (metric as CaseMetric) : undefined,
    })
  }

  const toggle = <T,>(list: readonly T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((item) => item !== value))

  const chips: { key: string; label: string; remove: () => void }[] = []
  if (params.category) chips.push({ key: 'category', label: `Category: ${categoryName(categories, params.category)}`, remove: () => setFilters({ ...base, category: undefined }) })
  if (params.severity.length) chips.push({ key: 'severity', label: `Severity: ${params.severity.map((s) => statusLabel({ kind: 'severity', value: s })).join(', ')}`, remove: () => setFilters({ ...base, severity: [] }) })
  if (params.caseType) chips.push({ key: 'caseType', label: `Type: ${caseTypeText(params.caseType)}`, remove: () => setFilters({ ...base, caseType: undefined }) })
  if (params.status.length) chips.push({ key: 'status', label: `Status: ${params.status.map((s) => statusLabel({ kind: 'caseInternal', value: s })).join(', ')}`, remove: () => setFilters({ ...base, status: [] }) })
  if (params.metric) chips.push({ key: 'metric', label: `${metricChipPrefix ?? 'Which cases: '}${metricWhichText(params.metric)}`, remove: () => setFilters({ ...base, metric: undefined }) })

  return (
    <Panel ariaLabel="Filters" className="p-4 md:p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PeriodPicker
          value={{ period: params.period, from: params.from, to: params.to }}
          onApply={(value) => setFilters({ ...base, period: value.period, from: value.from, to: value.to })}
          customDefaultHint={kind === 'audit' ? 'Without dates: the last 3 months' : undefined}
        />
        {actions}
      </div>
      <form noValidate onSubmit={apply} className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-category`}>Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id={`${id}-category`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any category</SelectItem>
                  {params.category && categoryName(categories, params.category).endsWith('(inactive)') ? (
                    <SelectItem value={params.category}>{categoryName(categories, params.category)}</SelectItem>
                  ) : null}
                  {categories.map((top) => (
                    <SelectGroup key={top.code}>
                      <SelectLabel>{top.name}</SelectLabel>
                      <SelectItem value={top.code}>All sub-categories</SelectItem>
                      {top.children.map((child) => (
                        <SelectItem key={child.code} value={child.code}>
                          {child.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-type`}>Case type</Label>
              <Select value={caseType} onValueChange={setCaseType}>
                <SelectTrigger id={`${id}-type`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ANY}>Any type</SelectItem>
                  {CASE_TYPES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {caseTypeText(value)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Severity</legend>
            {REPORT_SEVERITIES.map((value) => (
              <div key={value} className="flex items-center gap-2">
                <Checkbox id={`${id}-v-${value}`} checked={severity.includes(value)} onCheckedChange={(on) => setSeverity((l) => toggle(l, value, on === true))} />
                <Label htmlFor={`${id}-v-${value}`}>{statusLabel({ kind: 'severity', value })}</Label>
              </div>
            ))}
          </fieldset>
          {kind === 'audit' ? (
            <>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-medium">Status</legend>
                {REPORT_STATUSES.map((value) => (
                  <div key={value} className="flex items-center gap-2">
                    <Checkbox id={`${id}-s-${value}`} checked={status.includes(value)} onCheckedChange={(on) => setStatus((l) => toggle(l, value, on === true))} />
                    <Label htmlFor={`${id}-s-${value}`}>{statusLabel({ kind: 'caseInternal', value })}</Label>
                  </div>
                ))}
              </fieldset>
              <div className="flex flex-col gap-1">
                <Label htmlFor={`${id}-metric`}>Which cases</Label>
                <Select value={metric} onValueChange={setMetric}>
                  <SelectTrigger id={`${id}-metric`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY}>{metricWhichText(null)} (default)</SelectItem>
                    {METRICS.filter((m) => m.value !== 'CREATED').map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.which}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Apply</Button>
          <Button type="button" variant="outline" onClick={() => setFilters(emptyFilters(kind))}>
            Clear all
          </Button>
        </div>
      </form>
      {chips.length > 0 ? (
        <ul aria-label={`Applied filters (${periodLabel(params.period)})`} className="flex flex-wrap gap-2">
          {chips.map((chip) => (
            <li key={chip.key}>
              <Button type="button" variant="outline" size="sm" onClick={chip.remove} aria-label={`Remove ${chip.label}`}>
                {chip.label}
                <X aria-hidden="true" className="size-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </Panel>
  )
}
