import { Link } from 'react-router'
import { DataTable, type DataTableColumn } from '@/components/data/DataTable'
import { StatusBadge } from '@/components/data/StatusBadge'
import { statusLabel } from '@/components/data/statusLabel'
import { Badge } from '@/components/ui/badge'
import { formatDateTime } from '@/lib/format'
import { closureTypeText } from '@/lib/outboundText'
import type { ReportCaseRow } from '@/types/api'

const linkClass = 'font-mono font-medium text-primary underline-offset-4 hover:underline'

type AuditTableProps = {
  rows: ReportCaseRow[]
  busy: boolean
  /** Where the history's back link returns (the list URL with its filters, §2). */
  from: string
  /** `reports.export.pii`: show the Customer column (§3.3). */
  showCustomer: boolean
}

const time = (iso: string | null | undefined) => (iso ? formatDateTime(iso) : '—')

/**
 * The audit case rows (05-business/frontend.md §3.3 Columns; BUS-03.1/03.2, NFR-PRIV): lifecycle timestamps in IST, masked contact,
 * text badges; the customer only for `.pii` holders.
 */
export function AuditTable({ rows, busy, from, showCustomer }: AuditTableProps) {
  const columns: DataTableColumn<ReportCaseRow>[] = [
    {
      id: 'reference',
      header: 'Case ID',
      cell: (row) => (
        <Link to={`/audit/cases/${row.reference}`} state={{ from }} className={linkClass}>
          {row.reference}
        </Link>
      ),
    },
    { id: 'category', header: 'Category', cell: (row) => `${row.topCategoryName} › ${row.categoryName}` },
    { id: 'severity', header: 'Severity', cell: (row) => <StatusBadge kind="severity" value={row.severity} /> },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => (
        <span className="flex flex-col gap-1">
          <StatusBadge kind="caseInternal" value={row.status} />
          <span className="text-sm text-muted-foreground">Customer sees: {statusLabel({ kind: 'case', value: row.publicStatus })}</span>
        </span>
      ),
    },
    {
      id: 'owner',
      header: 'Team / assignee',
      cell: (row) => (
        <span className="flex flex-col">
          <span>{row.assigneeName ?? 'Unassigned'}</span>
          {row.teamName ? <span className="text-sm text-muted-foreground">{row.teamName}</span> : null}
        </span>
      ),
    },
    { id: 'created', header: 'Created (IST)', mobileLabel: 'Created', cell: (row) => time(row.createdAt) },
    { id: 'assigned', header: 'First assigned', cell: (row) => time(row.firstAssignedAt) },
    { id: 'resolved', header: 'Resolved', cell: (row) => time(row.resolvedAt) },
    {
      id: 'closed',
      header: 'Closed',
      cell: (row) =>
        row.closedAt ? (
          <span className="flex flex-col">
            <span>{time(row.closedAt)}</span>
            <span className="text-sm text-muted-foreground">{closureTypeText(row.closureType)}</span>
          </span>
        ) : (
          '—'
        ),
    },
    {
      id: 'sla',
      header: 'SLA due',
      cell: (row) => (
        <span className="flex flex-col gap-1">
          <span>{time(row.slaDueAt)}</span>
          {row.overdue ? <Badge className="w-fit border-destructive/40 bg-destructive/10 text-destructive">Overdue</Badge> : null}
        </span>
      ),
    },
    { id: 'contact', header: 'Contact', cell: (row) => <span className="font-mono">{row.contactMsisdnMasked}</span> },
    ...(showCustomer
      ? [
          {
            id: 'customer',
            header: 'Customer',
            cell: (row: ReportCaseRow) =>
              row.customerName || row.customerRef ? (
                <span className="flex flex-col">
                  <span>{row.customerName ?? '—'}</span>
                  <span className="text-sm text-muted-foreground">{row.customerRef ?? ''}</span>
                </span>
              ) : (
                '—'
              ),
          },
        ]
      : []),
  ]
  return <DataTable columns={columns} rows={rows} caption="Cases" busy={busy} rowKey={(row) => row.reference} />
}
