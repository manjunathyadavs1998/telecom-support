# 05 Business analytics and audit/export — frontend design

- Status: **Approved** (revision 1) · Date: 2026-11-29 · approved by user 2026-11-29: two trend charts, queue drill-down only when the period ends today, export confirm step only with customer details; other open questions on their defaults (design review skipped)
- BRD: BUS-01..BUS-03, BR-03, BR-05/06, BR-10, XC-01..XC-08, NFR-PRIV, NFR-A11Y, NFR-SEC, §8 (Analytics / export row incl. the outbound "Operational view"), §14 #11
- Backend contract: [`openapi.yaml`](openapi.yaml) A1–A7, [`backend.md`](backend.md) (Approved rev 2 + §11 erratum E1; review fixes #1–#4 in `main`:
  A3 also lists counted inactive categories, an aborted export drops the connection, A6 hides `REPORT_*` rows, a 422 export does not use the quota)
- Precedent (not restated): [`../04-outbound/frontend.md`](../04-outbound/frontend.md) (states, refetch rule L1–L3, 403 rule, `useQueueParams`
  URL rules, `DataTable`, `DateRangeFilter`, `Pagination`, `useSubmitGuard`, §6 common error row), [`../01-foundation/frontend.md`](../01-foundation/frontend.md)
  (§2 nav/guards, §7 client, `ApiError.retryAfterSec`, §14 FE-E1), [`../ui-refresh.md`](../ui-refresh.md) (tokens only, `Panel`, light theme, motion ≤ 250 ms)
- Visual: `docs/brd/images/out-bus-workspace.png` (5.9 analytics: tiles, daily trend, by-category) · Process: tests **deferred** (user, 2026-11-27), §7

## 1. Scope
**In:** `/analytics` dashboard (A1–A4) for business users and the outbound operational view; drill-down to `/audit` (A5) or the 04 queue;
`/audit` case report list (A5); case history (A6); CSV export (A7); generated 05 types; Recharts.
**Out:** general audit-log browsing, scheduled/XLSX/PDF exports, payment/plan aggregates (backend OQ 5, 10, 15), dark theme, polling, every test (§7).

Layout: `src/features/analytics/{dashboard,shared}/` and `src/features/audit/{list,history,export}/` (`queries.ts` per feature) ·
`src/lib/{reportText,download}.ts`. No new Zustand store (§5).

## 2. Routes and navigation
The two existing nav items (`navConfig.ts`, slice 05) lose their ComingSoon state (`pageRegistry`). No new sidebar entry.

| Route (id) | Screen | Required (all of; + parent's) | Crumb · title | BRD |
|---|---|---|---|---|
| `/analytics` (`analytics`, nav; section Operations if `case.read.queue`, else Business) | Dashboard | `analytics.read` | Analytics | BUS-01, BUS-02, §8 |
| `/audit` (`audit`, nav "Audit & export") | Case report list + export | `audit.read` | Audit & export | BUS-03.1, BUS-02.2 |
| `/audit/cases/:reference` (`audit-case`, child of `audit`) | Case history | — (inherits) | `SR-…` · "Case SR-… history" | BUS-03.2, BR-03 |

- `audit-case` declares `params: { reference: INBOUND_PARAM_PATTERNS.reference }` (03 FE1): a mismatch renders `NotFoundPage`, no API call.
- Export is an action on `/audit` inside `<Can allOf={['reports.export']}>`; the PII option inside `<Can allOf={['reports.export.pii']}>`.
- Back link on the history page: `location.state.from` (the list URL with its search), default `/audit`. No MSISDN or name in any URL, key or title.

### 2.1 Role matrix (server-enforced; the UI only reflects it, XC-01/02)
| Seed user | `/analytics` | Scope label (from `meta.scope`) | Drill-down target | `/audit` + history | Customer columns | Export · PII option |
|---|---|---|---|---|---|---|
| CUSTOMER, IN001, IN002 | `ForbiddenPage` | — | — | `ForbiddenPage` | — | — |
| OUT001–OUT003 (`case.read.queue`) | yes | "Your queue (your, your team's and unassigned cases)" | 04 queue `/outbound` | `ForbiddenPage` | — | — |
| SUP001 (+ `case.assign.any`) | yes | "Organisation" | 04 queue | `ForbiddenPage` | — | — |
| BUS001 (BUSINESS_ANALYST) | yes | "Organisation" | `/audit` | yes | no | yes · no |
| AUD001 (+ BUSINESS_AUDITOR) | yes | "Organisation" | `/audit` | yes | yes (+ notice) | yes · yes |

Drill target rule: `Can audit.read` → `/audit`; else `Can case.read.queue` → `/outbound`; else nothing is a link.

## 3. Screens
States follow 04 §3: skeleton while `isPending`; `EmptyState`; `ErrorState` with correlation id + Retry; a failed background refetch with data
keeps the data + inline "Couldn't refresh (time)"; a query 403 renders `ForbiddenPage` (XC-03). XC-08: tables become cards below `md`, dialogs
trap focus and return it to the trigger, badges carry text + icon (never colour only), one polite live region per page.

### 3.1 Dashboard `/analytics` (BUS-01, BUS-02, §8)
```
Analytics                                                [Period ▾ Last 7 days] [Refresh]
Updated 29 Nov 2026, 10:15 IST · Times in Asia/Kolkata (IST) · Scope: Organisation       ← ReportMetaLine (from A1 meta)
[Filters: Category ▾ · Severity ☐☐☐☐ · Case type ▾  [Apply] [Clear all]]   [chips]
[Completeness notice(s)]
[Created] [Open] [Resolved] [Closed] [Critical] [Overdue]                                  ← A1 tiles (2 / 3 / 6 columns: sm / md / xl)
[Panel "Opened vs closed per day" (A2) Chart|Table]   [Panel "Open cases at end of day" (A2) Chart|Table]
[Panel "Cases by category and severity" (A3) Chart|Table]
```
**Data:** `useCaseSummary(f)` A1, `useCaseTrend(f)` A2, `useCaseDistribution(f)` A3, `useReportCategories()` A4; each panel has its own
loading/error state, so a failed A3 does not hide the tiles. [Refresh] refetches the three (announces "Updated").

**Period picker (BUS-01.3, XC-05):** `Select` Today · Yesterday · Last 7 days (default) · Last 30 days · Custom range. Custom reveals the
`DateRangeFilter` inputs (IST hint) and an [Apply]. Validation (§6) mirrors backend §3 so the server's 400 is a fallback. The meta line shows the
**echoed** `meta.filters.from`–`to` ("23 – 29 Nov 2026"), never the client's own computation.

**Meta line (BUS-01.4):** "Updated {generatedAt, IST}" · "Times in Asia/Kolkata (IST)" · "Scope: {Organisation | Your queue …}" (§2.1) ·
when `asOf` < `generatedAt` − 1 min (a past period): "Open, critical and overdue are as of {asOf, IST}".

**Tiles (BUS-01.1/01.5):** six, in A1 order, label + count (`en-IN` grouping) + a one-line definition (`reportText.metricHint`):
Created "opened in the period" · Open "not resolved at {as-of}" · Resolved "resolved in the period" · Closed "closed in the period" · Critical
"open critical at {as-of}" · Overdue "open past SLA at {as-of}" (danger tone + icon when > 0). A drillable tile (§3.2) is a `Link` named
"Overdue: 3 cases. View cases"; any other tile is plain text (no link styling, no button).

**Trend (BUS-01.2):** two charts, never a dual axis (dataviz rule): (a) "Opened vs closed per day" = `LineChart` of `created`, `resolved`,
`closed` per bucket (3 categorical tokens, legend + direct end labels); (b) "Open cases at end of day" = single-series line of `openAtEnd`
(title names it, no legend). A bucket with `partial: true` has a hollow marker + dashed last segment and "(in progress)" in tooltip and table.
X axis = IST dates (`formatDate`, `d MMM`), crosshair tooltip with all series.

**Distribution (BUS-02.1/02.3):** horizontal stacked `BarChart`, one bar per top-level category (sum of its leaves), segments LOW → CRITICAL
on a 4-step single-hue sequential ramp (ordinal), legend with text. Codes/names/counts only (A3 has no customer data, BUS-02.3).
Cells whose `categoryCode` is not in A4 (inactive, review #1) are listed last with "(inactive)".

**Accessible alternative (NFR-A11Y):** every chart panel has `Tabs` "Chart | Table" (tab state local). The chart `svg` is `aria-hidden`; the
`figure` has a `figcaption` summary ("124 created, 82 closed over 7 days; most on 27 Nov: 31"). Tables: trend = Date · Created · Resolved ·
Closed · Open at end of day; distribution = rows top-level › leaf, columns Low · Medium · High · Critical · Total created · Open now, with a
total row equal to `totalCreated`. Drill-down links (§3.2) live in the table cells; chart click drills for pointer users only.

**Zero / partial (BUS-02.4):** `meta.empty` → tiles show 0, chart panels show `EmptyState` "No cases in this period for these filters" +
[Clear filters] (filters set) or "Try a longer period" (none). `completeness.reasons`, shown as info `Alert`s above the tiles (survive refetch,
L3): `CURRENT_DAY_IN_PROGRESS` "Today is still in progress: today's figures will change." · `BEFORE_FIRST_CASE` "There is no data before
{dataAvailableFrom}: the period starts before the first recorded case." 400 → filter `Alert` with `detail`, last data kept.

**Filters (URL, XC-04):** `period`, `from`, `to` (CUSTOM only), `category`, repeated `severity`, `caseType`; applied with [Apply], removable
chips, [Clear all] resets to `LAST_7_DAYS`. Category `Select` from A4 grouped by top level ("All sub-categories" = the top-level code).

### 3.2 Drill-down (BUS-02.2, backend R5, OQ 13)
Links carry the **echoed** effective filters (`meta.filters`) so the target total equals the source count (same snapshot aside). Count 0 → no link.

| Source | Business user → `/audit?…` (+ `period=CUSTOM&from&to` from the echo, `category`, `severity`, `caseType`) | Operational view → `/outbound?…` |
|---|---|---|
| Created tile | `metric=CREATED` | `from`,`to` (created window), `category`, `severity` |
| Open · Critical · Overdue tiles | `metric=OPEN` · `CRITICAL` · `OVERDUE` | only when the echoed `to` is today (current backlog): `from` = today − 365 d, `to` = today, `status` = the 6 open statuses · + `severity=CRITICAL` · + `overdue=1`; link hint "Opens your queue: cases created in the last 12 months" (OQ 2) |
| Resolved · Closed tiles | `metric=RESOLVED` · `CLOSED` | not a link (backend OQ 13) |
| Distribution cell (leaf × severity) "created" | `metric=CREATED`, `category`=leaf, `severity`=cell | created window, `category`=leaf, `severity`=cell |
| Distribution "Open now" / top-level total | `metric=CREATED` + `status`=6 open statuses / `category`=top | same mapping on the queue |
| Trend table day cell Created · Resolved · Closed | `period=CUSTOM&from=to=day`, `metric` = column | Created only: `from`=`to`=day |

Operational view: if `caseType` is set, no queue links (the queue has no type filter) and the hint "Drill-down to the queue is off while a case
type is selected" shows once. Cells of inactive categories link to `/audit` (A5 accepts any existing code, active or not); for queue-scope users they are not links (OQ 4). `drillDown.ts` is pure and the only place with this table.

### 3.3 Audit case list `/audit` (BUS-03.1/03.2, BUS-02.2, NFR-PRIV)
```
Audit & export                                                            [Export CSV]   ← Can reports.export
[Filters: Period ▾ · Category ▾ · Severity ☐ · Case type ▾ · Status ☐×8 · Which cases ▾ (metric)  [Apply] [Clear all]]  [chips]
[PII notice (AUD001)]  "1 240 cases · Created 1 Sep – 29 Nov 2026 (IST) (default) · Updated 10:15 IST"   Sort ▾
[DataTable]  [Pagination]
```
- **Data:** `useReportCases(params)` A5, `size` 20, `keepPreviousData` for paging. Default (no URL filters) = server `CUSTOM` last 3 months
  (BR-05), echoed in the caption with "(default)". **Which cases** (`metric`): Created in the period (default) · Resolved in the period · Closed
  in the period · Open at period end · Open critical at period end · Overdue at period end; a drill-down arrival shows the chip "From the
  dashboard: Overdue". Status checkboxes use `caseInternal` labels. The whole filter set (incl. period picker of §3.1, default Custom) is in the URL.
- **Sort** (`Select`, URL `sort`): Created newest (default) / oldest · Updated · SLA due · Resolved · Closed · Severity, each asc/desc = the
  A5 whitelist (`REPORT_SORTS`). Any filter or sort change resets the page.
- **Columns:** Case ID (link, mono, `state.from`) · Category › sub · Severity · Status (badge + "Customer sees: …") · Team / Assignee
  ("Unassigned") · Created · First assigned · Resolved · Closed (+ closure type) · SLA due ("Overdue" badge) · Contact `contactMsisdnMasked`
  · **Customer** (name + ref) only for `Can reports.export.pii` (cell "—" when null). Times IST (`formatDateTime`), nulls "—".
- **PII notice** (AUD001 only): "Customer details are shown because you can export personal data. Each page you view is logged." (R8).
- States: skeleton rows · empty "No cases match these filters" + [Clear all] · 400 → filter `Alert` with `detail` (last page kept) · error.
  **No refetch on window focus** for A5/A6 (each PII fetch writes `REPORT_PII_VIEWED`); [Refresh] instead (OQ 5).

### 3.4 Case history `/audit/cases/:reference` (BUS-03.2, BR-03, BR-04)
- Header: "SR-…" + status badge + severity + "Overdue". Panel **Lifecycle** (`dl`): type, channel, category › sub, team, assignee, created,
  first assigned, response due, SLA due, resolved, closed + closure type ("Customer confirmed" / "Verification window elapsed"),
  "Reopened N times", last updated, contact (masked); customer name + ref only when present.
- Panel **History** (`ol`, oldest first, A6 `entries`): time (IST) · source badge "Case activity" / "Audit log" · what happened
  (`reportText.historyText`: CREATED "Case created"; STATUS_CHANGED "Status: {from} → {to}" with `caseInternal` labels; ASSIGNED
  "Assigned: {from or Unassigned} → {to}"; audit actions via a label map, unknown → the action code) · actor ("System" when null) · outcome
  badge when FAILURE / DENIED · `details` as a `dl` with labels for `mode`, `closureType`, `source`, `reason`, `remarks`; free text (only sent
  to `.pii` holders) is labelled "May contain personal data"; unknown keys as `key: value`. All values render as text, never HTML.
- States: skeleton · 404 → `ErrorState` "Case SR-… was not found" + back link (cache removed, L1) · error + Retry · no entries → "No history recorded".

### 3.5 Export dialog (BUS-03.3/03.4, XC-06, §14 #11; A7)
Opened from [Export CSV] on `/audit`; exports exactly the **applied** list filters (URL), never unapplied input.

| Step | Content |
|---|---|
| 1 Options | "Export cases as CSV" · the filter summary from the last A5 echo + "About {totalItems} rows" · Format: CSV (text) · ☐ "Include customer details (customer ref, name, account ref, full mobile number)" only for `Can reports.export.pii` · note "Exports are logged with your name, the time, the filters and the file type." · [Cancel] [Export CSV] / [Continue] when PII is ticked |
| 2 Confirm (PII only) | "This file will contain personal data for up to {totalItems} customers. Store it securely and delete it when you no longer need it." · [Back] [Export with customer details] |
| Running | button "Preparing file…" (disabled, `aria-busy`), [Cancel] aborts the request (`AbortController`) |

`useExportCases` = `useMutation` → `apiClient.POST('/api/v1/reports/case-exports', { body, parseAs: 'blob', signal })` (CSRF header from
the 01 middleware; **no `Idempotency-Key`**, backend §3.1), guarded by `useSubmitGuard` (one POST per click), never retried.
`lib/download.ts` `saveResponseFile(response, blob, fallback)` takes the filename from `Content-Disposition` (`filename*=` then `filename=`,
path characters stripped, must end `.csv`, fallback `cases_{from}_{to}.csv`), clicks a temporary `<a download>` from an object URL and
revokes it. Nothing is stored in browser storage.

| A7 result | Shown | Then |
|---|---|---|
| 200 | toast "Downloaded {filename}"; announcement | close; focus to [Export CSV] |
| network error / aborted body (status 0, server-aborted stream, review #2) | root "The download was interrupted and no file was saved. Try again." | stay open |
| 400 `errors[]` | root "These filters can't be exported: {detail}" | stay |
| 403 | with PII: "You can't export customer details." else "You don't have permission to export." (+ correlation id) | stay |
| 422 `export_too_large` | root "This export has {rowCount} rows; the limit is {maxRows}. Narrow the period or filters and try again." | stay |
| 429 | root "Export limit reached. Try again in {m:ss}." live countdown from `retryAfterSec` (default 60 s); [Export] disabled until 0. The deadline is held by `AuditPage`, so closing the dialog keeps it | stay |
| 413 · 415 · 5xx | 04 §6 common row (generic + correlation id) | stay |

## 4. Shared components and helpers introduced
| Component / helper | API | Used by |
|---|---|---|
| `useReportParams(kind: 'analytics' \| 'audit')` (`analytics/shared`) | URL ⇄ typed `ReportParams` (04 `useQueueParams` rules: invalid → dropped + `INVALID_LINK_NOTICE`, filter change resets page); `toQuery()` for A1–A5, `toExportBody()` for A7. Unknown category codes are kept (inactive ones are valid on A5) | dashboard, list, export |
| `PeriodPicker` | `{value: {period, from?, to?}, onApply}`; presets + Custom with `DateRangeFilter` inputs | dashboard, list |
| `ReportFilterBar` | category (A4), severity, case type, + (audit) status, metric; [Apply] [Clear all], chips | dashboard, list |
| `ReportMetaLine`, `CompletenessNotice` | `{meta}` | dashboard |
| `MetricTiles` | `{summary, drill: (metric) => To \| null}` | dashboard |
| `ChartPanel` | `{title, summary, chart, table, empty}` → `Panel` + `Tabs` Chart/Table + `figure`/`figcaption` | trend, distribution |
| `TrendCharts`, `DistributionChart` (Recharts, lazy page chunk) | `{trend}` / `{distribution, categories, drill}` | dashboard |
| `drillDown.ts` | `drillTarget(source, meta.filters, can)` → `To \| null` (§3.2) | tiles, tables, chart clicks |
| `HistoryList` | `{entries}` | history |
| `ExportDialog`, `useExportCases`, `lib/download.ts` | §3.5 | list |
| `lib/reportText.ts` | `periodText`, `metricText`, `metricHint`, `scopeText`, `reportSortText`, `historyText`, `auditActionText`, `detailLabel`, `exportProblemText` | 05 |
| Chart tokens (`styles/globals.css`) | `--chart-1..3` (categorical, fixed order Created, Resolved, Closed), `--chart-seq-1..4` (one hue, LOW→CRITICAL), validated with the dataviz validator (CVD ΔE ≥ 8, contrast) on `--surface`; status tones stay reserved | charts |
| Types | `gen-api.mjs` += `05-business`; `types/api/index.ts`: `paths05` in `paths`, + `CaseMetricsSummary`, `CaseTrend`, `TrendBucket`, `CaseDistribution`, `DistributionCell`, `ReportCategory`, `ReportCaseRow`, `ReportCasePage`, `CaseHistoryEntry`, `ReportCaseHistory`, `CaseExportRequest`, `ReportProblem`, `ReportPeriodKind`, `CaseMetric`, `ReportScope`, `ReportFilters`, `ReportMeta`, `Completeness`, `CaseType`. Shared schemas keep their 02/03/04 names | all |
| Dependency | `recharts` (ADR 0003), exact version, installed in the Linux container (CLAUDE.md Windows note); loaded only in the `analytics` page chunk | dashboard |

## 5. Client state
| State | Where | Why |
|---|---|---|
| All API data | TanStack Query. Keys: `['analytics','summary',q]`, `['analytics','trend',q]`, `['analytics','distribution',q]`, `['analytics','categories']`, `['reports','cases',q]`, `['reports','case',ref]` (`q` = the normalised URL query). `staleTime`: analytics 60 s (refetch on focus), categories 10 min, A5 30 s and A6 0 s with `refetchOnWindowFocus: false` (§3.3). A 404 history is `removeQueries`'d. Nothing to invalidate: 05 has no data-changing mutation (export only audits); logout clears all (01 §7) | server state |
| Period, filters, sort, page | URL | XC-04, shareable drill-down links |
| Chart/Table tab, dialog step, PII tick, abort controller, 429 deadline, notices | component state (`AuditPage` holds the 429 deadline) | transient UI |

No new Zustand store and no `localStorage`/`sessionStorage` (no filter here is PII). Nothing is optimistic (XC-07).

## 6. Forms and validation
The 04 §6 common row applies. Errors use `aria-describedby`/`aria-invalid`; focus moves to the first invalid field or the root `Alert`.

| Form | Zod schema fields | Server error mapping |
|---|---|---|
| Period / filters (both pages) | `period` ∈ `ReportPeriodKind`; CUSTOM: `from`, `to` required ISO dates, `from ≤ to`, ≤ 366 days, `to ≤ todayIst()` (`validateRange`); presets: no dates; `category` `^[A-Z0-9_]{1,32}$`; `severity` ⊆ `Severity` (≤ 4); `caseType` ∈ `CaseType`; `status` ⊆ `CaseStatus`; `metric` ∈ `CaseMetric`; `sort` ∈ `REPORT_SORTS`; `page` ≥ 1 | 400 → filter `Alert` with `detail` (+ `errors[]` messages), last data kept |
| Export | body from `toExportBody()`; `includePii` boolean (false unless ticked by a `.pii` holder) | §3.5 table |

## 7. Deferred tests (user decision 2026-11-27; listed in `docs/testing/test-plan.md` §3.5 by F9)
| Test (Vitest/RTL, Playwright) | Would prove | BRD |
|---|---|---|
| `reportRoutes.test.tsx` | CUSTOMER/IN001 → `ForbiddenPage` on all §2 routes, OUT001/SUP001 on `/audit*`, no API call; bad reference → NotFound | XC-02, BR-10 |
| `reportParams.test.ts` | URL ⇄ params; preset + dates, from > to, > 366 d, future `to` → dropped + notice; chips; Clear all | BUS-01.3, XC-05 |
| `drillDown.test.ts` | §3.2 table per role; count 0, Resolved/Closed (queue), caseType set, inactive category → `/audit` link (business) / no link (queue) | BUS-02.2 |
| `analyticsPage.test.tsx` | tiles = A1; meta line (generatedAt, IST, scope); empty + both partial notices; A3 error keeps tiles; tables carry the chart data | BUS-01, BUS-02.4 |
| `auditList.test.tsx` | filters/sort/paging in URL; masked contact; Customer column only for `.pii`; no focus refetch | BUS-03.1/03.2, NFR-PRIV |
| `caseHistory.test.tsx` | entry texts, outcome badges, details as text, free-text label, 404 state | BUS-03.2, BR-03 |
| `exportDialog.test.tsx` + `download.test.ts` | PII option per permission, confirm step, no idempotency header, filename parsing, 422/429 countdown/403/aborted copy, one POST per click | BUS-03.3/03.4, XC-06 |
| e2e `business.spec.ts` (BUS001, AUD001, OUT003) | Overdue tile → `/audit` total equal; AUD001 PII export downloads with 4 extra columns; OUT003 Created tile → queue | BUS-01..03 |

## 8. Open questions (defaults used until answered)
**Needs the user's decision at approval:**

| # | Question | Default |
|---|---|---|
| 1 | Trend form for "open-versus-closed" (BUS-01.2): the mock has one chart with Open and Closed lines, but backlog (stock) and closed per day (flow) differ in scale | Two charts: daily Created/Resolved/Closed, and Open at end of day (no dual axis) |
| 2 | Operational-view drill from Open/Critical/Overdue (backlog of any creation date) into the queue, whose created window is ≤ 366 days | Link only when the period ends today, with created window = last 366 days and the hint; older backlog is not reachable from the link |
| 3 | Confirmation for exports (XC-06) | The dialog is the confirmation for a non-PII export; an extra confirm step only with customer details |

**Other questions:**

| # | Question | Default |
|---|---|---|
| 4 | Drill into a distribution cell of an inactive category | Business: links to `/audit` (A5 accepts inactive codes; only unknown codes are 400). Queue users: not a link (the 04 queue filter lists active categories). Row labelled "(inactive)" |
| 5 | Refresh behaviour of PII lists (each fetch is audited) | A5/A6 never refetch on focus; manual [Refresh]; analytics refetch on focus, no polling |
| 6 | Warn before export when `totalItems` exceeds the row cap | No client cap (the limit is server config); the 422 message gives both counts |
| 7 | Distribution chart form (mock shows a donut by category) | Stacked horizontal bars by top-level category × severity (comparable lengths, severity visible); table for leaves |
| 8 | Page size / sort default of the audit list | 20; Created newest |
| 9 | Show the dashboard period picker as a header control like the mock | Yes, top right; Custom opens the date inputs in a popover on `md+`, inline below `md` |
