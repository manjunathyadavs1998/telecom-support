# 05 Business analytics and audit/export — backend design

- Status: **Approved** (revision 2) · Date: 2026-11-29 · approved by user 2026-11-29: OQ 1 own queue scope for agents, OQ 2 flow + backlog metrics, OQ 6/8 export defaults; other OQ defaults kept (design review skipped) · §11 erratum 05-E1 (backlog index) approved by user 2026-11-29
- BRD: BUS-01..BUS-03, BR-03, BR-05, BR-06, BR-10, XC-02, XC-04, XC-05, XC-06, NFR-PERF, NFR-PRIV, NFR-SEC, NFR-OBS, NFR-MAINT, §7.1, §8 (Analytics / export row incl. the outbound "Operational view"), §12 (data minimisation), §14 #11, §15 phase 5
- Conventions: [`../00-overview.md`](../00-overview.md) rev 4 (§1 module row "Analytics & reports" is filled in here; edges in §1 below need a rev 5 note on approval) · Contract: [`openapi.yaml`](openapi.yaml) (shared components copied verbatim from 01/03/04, as 03/04 did) · Precedents: [`../04-outbound/backend.md`](../04-outbound/backend.md) (scope S, R1 counts, PR #17 time reads), [`../../slices/04-outbound/review.md`](../../slices/04-outbound/review.md) (#1 lock order, #2 REPEATABLE READ snapshot)

## 1. Scope

**In:** case dashboard metrics for a period (tiles, daily trend, category × severity distribution) with freshness and time zone
(BUS-01, BUS-02); the same metrics as the outbound "operational view" over the caller's queue scope (§8); an audit case list with
lifecycle timestamps and a per-case history (BUS-03.1/03.2); a CSV export of that list with role-based columns, audited (BUS-03.3/03.4).

**Out:** general audit-log browsing (logins, reactivations, payments; OQ 10), scheduled or emailed reports, XLSX/PDF (OQ 5), async
export jobs (OQ 6), payment/plan analytics (§8 "Aggregate only" rows; OQ 15), Business case assignment (01 OQ 6; OQ 14), caching (OQ 12).

**Module:** new `analytics` (`com.telecom.support.analytics`; 00-overview §1 row). New edges: **`analytics → servicecase`** (public
`CaseReporting` API, §6.1) and **`analytics → identity`** (`CurrentUser`, `Permissions`). `analytics` uses `audit` and `common` like every
module; nothing depends on `analytics`. `ArchitectureTest.ALLOWED_FEATURE_EDGES` gains `"analytics", Set.of("servicecase", "identity")`.
All SQL over `cases`/`case_activity`/`categories` stays in `servicecase` (it owns them); `audit_events` reads stay in `audit`.

## 2. Data model (Flyway V12, indexes only)

No new table: metrics are live read-only queries on `cases` (incl. V11 `resolved_at`, `closed_at`, `closure_type`, `reopen_count`),
`case_activity`, `categories`; exports are logged in `audit_events` (00-overview §1). Times are UTC `DATETIME(6)`, read as
`LocalDateTime` then `toInstant(UTC)` (PR #17, never `Timestamp.toLocalDateTime()`).

| Migration / script | Content |
|---|---|
| `V12__analytics.sql` | `CREATE INDEX ix_cases_closed ON cases (closed_at)` (closed flow, M3); `CREATE INDEX ix_cases_report ON cases (created_at, resolved_at, severity, category_id, sla_due_at)` (created flow M1 and distribution D1: range on `created_at` in W); `CREATE INDEX ix_cases_backlog ON cases (resolved_at, created_at, severity, sla_due_at)` (backlog M4–M6 and the R2 baseline: range `resolved_at IS NULL OR resolved_at >= :A` reads only cases open at A; §11 E1). No permission change: `analytics.read`, `audit.read`, `reports.export`, `reports.export.pii` exist (V2, `identity/Permissions`) |
| `db/seed/R__05_business.sql` (dev) | ~60 cases spread over the last 45 IST days on 3+ top-level categories and all severities: created only, resolved, resolved+closed, reopened once, open overdue, open CRITICAL, one created at 23:50 IST and one at 00:10 IST (bucket edges); STATUS_CHANGED/ASSIGNED activity rows; one customer named `=1+1` (CSV injection check); inserted only when missing (append-only tables) and consistent with the V11 CHECKs |
| test-data `R__test_users_05_business.sql` | same shapes on its own customer (`CUST-T-0011`), fixed relative dates, for the deferred §9 ITs |

## 3. Business rules and metric definitions

**Period** (all endpoints): `period` = `TODAY | YESTERDAY | LAST_7_DAYS | LAST_30_DAYS | CUSTOM` in `Asia/Kolkata` (`app.display-time-zone`).
`LAST_7_DAYS` = today−6 .. today, `LAST_30_DAYS` = today−29 .. today. `CUSTOM` uses `from`/`to` with 00-overview §3 rules (inclusive,
`from ≤ to`, ≤ 366 days, `to`-only = `to` − 3 months, both omitted = last 3 months); `to` after today → 400; `from`/`to` with a preset
period → 400. Default: A1–A3 `LAST_7_DAYS`, A5/A7 `CUSTOM` (3 months, BR-05/06). Window W = UTC half-open `[S, E)` from the IST
dates; **as-of** `A = min(E, now)`. Filters: `categoryCode` (top level = itself + children, as 04 R2; unknown → 400), `severity[]`,
`caseType` (REQUEST | COMPLAINT, §12), and on A5/A7 also `status[]`, `metric`. **Scope**: `ORGANISATION`, or `QUEUE` (04 scope S:
own + own team + unrouted pool) when the caller holds `case.read.queue` without `case.assign.any` (operational view, OQ 1).

| # | Metric (BUS-01.1, BUS-01.5) | Exact SQL predicate (plus filters and scope) | Lifecycle meaning |
|---|---|---|---|
| M1 | `created` | `created_at >= :S AND created_at < :E` | cases opened in the period |
| M2 | `resolved` | `status IN ('RESOLVED','CLOSED') AND resolved_at >= :S AND resolved_at < :E` | issue addressed in the period (04 R8); still counted after closure |
| M3 | `closed` | `closed_at >= :S AND closed_at < :E` | closure completed in the period (CUSTOMER_CONFIRMED or WINDOW_ELAPSED) |
| M4 | `open` | `created_at < :A AND (resolved_at IS NULL OR resolved_at >= :A)` | backlog at A, any creation date: not RESOLVED/CLOSED (CREATED, ASSIGNED, IN_PROGRESS, PENDING_*, REOPENED); for A = now this equals `status NOT IN ('RESOLVED','CLOSED')` |
| M5 | `critical` | M4 `AND severity = 'CRITICAL'` | open critical at A (as 04 R1) |
| M6 | `overdue` | M4 `AND sla_due_at < :A` | open past the SLA due time at A (as 04 R1, OQ 6 of 04) |

Known limit (OQ 3): a reopen clears `resolved_at`/`closed_at` (04 R9), so M2/M3 drop that case and M4 counts it open from creation
for past as-of times. Current values are exact; a replay from `case_activity` is deferred.

| # | Rule | Enforced where | BRD |
|---|---|---|---|
| R1 | **Summary** A1: M1–M6 for W: M1 count over `ix_cases_report`, one `SUM(CASE …)` backlog statement for M4–M6 with `(resolved_at IS NULL OR resolved_at >= :A) AND created_at < :A` over `ix_cases_backlog` (§11 E1), + M2/M3 counts; response echoes `period`, effective `from`/`to`, `asOf` = A, `generatedAt` = now, `timeZone` = `Asia/Kolkata`, `scope`, `completeness` (R4) | `AnalyticsService`, `CaseReporting.summary` | BUS-01.1/01.3/01.4/01.5 |
| R2 | **Trend** A2: one bucket per IST day of W (zero-filled in Java, oldest first): `created_d`, `resolved_d`, `closed_d` = M1–M3 with `GROUP BY DATE(DATE_ADD(<col>, INTERVAL :offsetMinutes MINUTE))`, and `openAtEnd_d` = M4 at `min(end of day d, now)` computed as `B + Σ_{d' ≤ d}(created_d' − resolvedAll_d')`, where B = M4 at S and `resolvedAll_d` counts every `resolved_at` in day d (exact identity, since `resolved_at ≥ created_at`). 4 grouped statements + 1 baseline. `offsetMinutes` = zone offset at S; if the zone has a transition inside W → 500 config error (Asia/Kolkata has none) | `AnalyticsService`, `CaseReporting.trend` | BUS-01.2, XC-05 |
| R3 | **Distribution** A3: M1 grouped by leaf category × severity, plus how many of those are `open` now (status not RESOLVED/CLOSED); rows carry leaf + top-level code/name; every active category is listed with zeros (A4 order). Only counts and codes, never a case reference, name or number (BUS-02.3) | `AnalyticsService`, `CaseReporting.distribution` | BUS-02.1/02.3 |
| R4 | **Zero / partial data** (BUS-02.4): totals 0 → `empty: true`. `completeness.partial = true` with reasons `CURRENT_DAY_IN_PROGRESS` (W contains today; the today bucket has `partial: true`) and/or `BEFORE_FIRST_CASE` (S earlier than `MIN(created_at)` in scope, returned as `dataAvailableFrom`) | `AnalyticsService` | BUS-02.4, BUS-01.4 |
| R5 | **Drill-down** (BUS-02.2): A5 accepts `metric` = M1–M6 with the same period/filters and applies the same predicate, so `totalItems` equals the tile or cell count (same snapshot moment aside). Business users drill into A5 (`audit.read`); an operational-view user drills into the 04 queue O2 (FE maps filters; OQ 13). Without `metric` A5 uses M1 | `CaseReporting.search` | BUS-02.2, BUS-01.5 |
| R6 | **Audit case list** A5 (`audit.read`, scope ORGANISATION): paged (00-overview §3, size ≤ 100), sort whitelist `createdAt` (default desc), `updatedAt`, `slaDueAt`, `resolvedAt`, `closedAt`, `severity` (`FIELD(...)` fragment), tie-break `id`. Row = reference, case type, channel, top/leaf category, severity, status, public status, team name, assignee name, lifecycle timestamps `createdAt`, `firstAssignedAt` (MIN ASSIGNED activity, one batch query per page), `responseDueAt`, `slaDueAt`, `resolvedAt`, `closedAt`, `closureType`, `reopenCount`, `updatedAt`, `overdue`; `contactMsisdnMasked` (`******` + last 4). Holders of `reports.export.pii` also get `customerRef`, `customerName` (`AccountLookup.caseContexts`, one call per page) | `CaseReportService`, `CaseReporting.search` | BUS-03.1/03.2, NFR-PRIV |
| R7 | **Case history** A6 (`audit.read`): R6 fields + chronological entries from `case_activity` (CREATED, STATUS_CHANGED, ASSIGNED with names via `CaseTimelineAssembler`; NOTE rows never, BR-04) and `audit_events` for `entity_type='CASE' AND entity_id=:ref` (≤ 200, `AuditService.forEntity`): action, outcome, actor name, time, and only whitelisted `details` keys (`mode`, `from`, `to`, `closureType`, `source`, `fromUserId`/`toUserId` as names). Free text (`reason`, `remarks`) only for `reports.export.pii` holders (may hold personal data; 04 OQ 17). Unknown reference → 404 | `CaseReportService`, `AuditService.forEntity` | BUS-03.2, BR-03 |
| R8 | **Sensitive view audit**: an A5 page or A6 response that includes `customerName`/`customerRef` writes `REPORT_PII_VIEWED` (independent tx) | `CaseReportService` | NFR-PRIV |
| R9 | **Export** A7: see §3.1 | `CaseExportService`, `CsvWriter`, `ExportGate` | BUS-03.3/03.4, XC-06 |

### 3.1 Export (A7)

| Aspect | Rule |
|---|---|
| Request | `POST /reports/case-exports` JSON body = A5 filters (`period`, `from`, `to`, `categoryCode`, `severity[]`, `caseType`, `status[]`, `metric`) + `includePii` (default false). POST: needs CSRF, keeps filters out of URLs, and the call has a side effect (audit) |
| Format | CSV (RFC 4180), UTF-8 with BOM, CRLF, header row; `Content-Type: text/csv; charset=UTF-8`, `Content-Disposition: attachment; filename="cases_<from>_<to>_<yyyyMMddHHmmss IST>.csv"`. Times ISO-8601 in Asia/Kolkata with offset (`2026-11-29T10:15:00+05:30`); booleans `true/false`; nulls empty |
| Injection | every cell starting with `=`, `+`, `-`, `@`, TAB or CR is prefixed with `'`; cells with `,`, `"`, CR, LF are quoted, `"` doubled (OWASP CSV injection) |
| Columns | base = the R6 row fields in R6 order incl. `contactMsisdnMasked`. `includePii: true` needs `reports.export.pii` (else 403 via `DeniedAccessRecorder`, no file) and adds `customerRef`, `customerName`, `accountRef`, `contactMsisdn` (full). Never: email, address, subject, description, notes, remarks, reasons (BUS-03.3, §12 minimisation; OQ 8, 9) |
| Size | count first; `> app.reports.export.max-rows` (50 000) → 422 `export_too_large` with `detail` giving the count, nothing streamed (OQ 6); 0 rows → a header-only file |
| Streaming | synchronous, in the request thread, inside one `@Transactional(readOnly = true, isolation = REPEATABLE_READ)`: the **count is the first consistent read**, so it fixes the snapshot and every page matches it (04 review #2 lesson). Rows in keyset pages of 1000 (`id > :lastId ORDER BY id LIMIT 1000`), each page enriched (names, first-assigned, PII contexts) and flushed to the response output stream; memory bounded to one page. No locking reads, so no lock-order risk (04 review #1) |
| Rate / concurrency | `ExportGate`: ≤ 10 exports per user per rolling hour and ≤ 2 running per instance (`app.reports.export.{per-user-per-hour, max-concurrent}`) → 429 `too-many-requests` + `Retry-After` (per instance until 06, as 03 OQ 15) |
| Idempotency | no `Idempotency-Key`: an export changes no business state (NFR-REL covers create/payment/reactivation); every download is a new disclosure and is audited on its own |
| Audit (BUS-03.4) | after the count and before the first byte, `REPORT_EXPORTED` SUCCESS is committed in an independent tx (§7). A stream error or client abort afterwards adds `REPORT_EXPORT_FAILED` (reason `stream_error`); 422/429 add `REPORT_EXPORT_FAILED` (reason `too_large` / `rate_limited`). Logs carry the correlation id and row count only, never cell values |

## 4. Authorization and scope

| Endpoint / action | Permission (`@PreAuthorize`) | Record scope rule |
|---|---|---|
| A1–A4 analytics | `analytics.read` (BUSINESS_ANALYST, BUSINESS_AUDITOR via analyst, OUTBOUND_AGENT, SUPERVISOR) | `QUEUE` (04 S) for `case.read.queue` holders without `case.assign.any`; else `ORGANISATION`. Echoed as `scope`. Aggregates only (BUS-02.3) |
| A5, A6 audit view | `audit.read` (BUSINESS_ANALYST and AUDITOR) | ORGANISATION; customer fields only with `reports.export.pii` (§8 "Aggregate / audited scope", 01 §3.2) |
| A7 export | `reports.export`; `includePii` also `reports.export.pii` (BUSINESS_AUDITOR, §14 #11) | ORGANISATION; columns per §3.1 |

CUSTOMER, INBOUND_AGENT and REACTIVATION_APPROVER hold none of these → 403 on all; OUTBOUND roles → 403 on A5–A7. Scope and
permissions come from the principal only (BR-10). Every 403 goes through the 01 `AccessDeniedListener`/`DeniedAccessRecorder`.

## 5. Endpoints (details in openapi.yaml)

Common errors 401, 403, 500; query/body validation 400 (with `errors[]`). Mutations need `X-XSRF-TOKEN`. Every response has `X-Correlation-Id`.

| # | Method | Path (`/api/v1`) | Permission | Idem. | Response / extra errors |
|---|---|---|---|---|---|
| A1 | GET | `/analytics/case-summary?period&from&to&categoryCode&severity&caseType` | analytics.read | read | 200 `CaseMetricsSummary` · 400 |
| A2 | GET | `/analytics/case-trend?…same` | analytics.read | read | 200 `CaseTrend` · 400 |
| A3 | GET | `/analytics/case-distribution?…same` | analytics.read | read | 200 `CaseDistribution` · 400 |
| A4 | GET | `/analytics/case-categories` | analytics.read | read | 200 `ReportCategory[]` (active, both audiences, top levels with children) |
| A5 | GET | `/reports/cases?…same&status&metric&page&size&sort` | audit.read | read | 200 `ReportCasePage` (+ echoed effective filters) · 400 |
| A6 | GET | `/reports/cases/{reference}` | audit.read | read | 200 `ReportCaseHistory` · 404 |
| A7 | POST | `/reports/case-exports` `CaseExportRequest` | reports.export (+ `.pii`) | no (§3.1) | 200 `text/csv` stream · 400 · 403 · 413 · 415 · 422 `ReportProblem` `export_too_large` · 429 |

## 6. Components

| Component (module) | Responsibility |
|---|---|
| `ReportPeriod`, `ReportWindow` (analytics) | §3 period → W, A, today flag; 400s; transition guard (R2) |
| `ReportFilterValidator`, `AnalyticsProperties` (`app.reports.export.*`) (analytics) | filter enums, category code via `CaseReporting.categories`, metric/status combos; config |
| `AnalyticsService`, `AnalyticsController` (A1–A4) (analytics) | R1–R4, scope from `CurrentUser`, `@Transactional(readOnly = true)` so one response reads one snapshot |
| `CaseReportService`, `ReportController` (A5–A7) (analytics) | R5–R8 |
| `CaseExportService`, `CsvWriter`, `ExportGate` (analytics) | §3.1 (writer is pure: escaping, BOM, CRLF, injection prefix) |
| `CaseReporting` (public), `CaseReportRepository` (module-private), records `ReportScope`, `CaseReportQuery`, `CaseMetrics`, `DailyCaseCounts`, `CategorySeverityCount`, `CaseReportRow`, `CaseHistoryEntry` (servicecase) | all SQL of M1–M6, R2–R7: fixed fragments per filter, named parameters, sort whitelist, scope S fragment shared with `OutboundScope` |
| `AuditService.forEntity(type, id, limit)` + `AuditRepository.findByEntity` (audit) | R7 read on `ix_audit_events_entity` |

### 6.1 Cross-module APIs (new; only these)

| API (owner) | Used by | Notes |
|---|---|---|
| `CaseReporting.summary/trend/distribution(CaseReportQuery, ReportScope)` | analytics | M1–M6 per §3; `ReportScope.organisation()` or `.queue(userId, teamId)` |
| `CaseReporting.search(query, page)`, `.exportPage(query, afterId, 1000, includePii)`, `.count(query)`, `.history(reference, includeFreeText)`, `.categories()` | analytics | rows carry names; PII contexts via the existing `AccountLookup.caseContexts` (servicecase → customer edge) only when asked |
| `AuditService.forEntity` (audit) | analytics, servicecase later | whitelisting of `details` keys is done by the caller (R7) |

**Performance (NFR-PERF):** budget P95 ≤ 500 ms for A1–A6 at 1 M cases (test-plan §3.5). Every statement is bounded by W or by the
backlog at A: M1 and D1 use `ix_cases_report`, M4–M6 and the R2 baseline `ix_cases_backlog`, M2 `ix_cases_status_resolved`, M3
`ix_cases_closed`; A1 ≤ 4 statements, A2 ≤ 5,
A3 1 + categories, A5 2 + 2 batch lookups per page. `EXPLAIN` of each statement is attached in the build task (no full scan of `cases`).

## 7. Audit actions (00-overview §6)

| Action | Outcome | Entity | `details` |
|---|---|---|---|
| `REPORT_EXPORTED` | SUCCESS (independent tx, before streaming) | REPORT/`CASES` | `reportType` CASES, `fileType` CSV, `filters` (effective period, from, to, categoryCode, severity, caseType, status, metric), `scope` ORGANISATION, `rowCount`, `columns[]`, `includesPii` |
| `REPORT_EXPORT_FAILED` | FAILURE (independent tx) | REPORT/`CASES` | same `filters`, `fileType`, `includesPii`, `reason` `too_large\|rate_limited\|stream_error`, `rowCount` (counted or written so far) |
| `REPORT_PII_VIEWED` | SUCCESS (independent tx) | REPORT/`CASES` or CASE/reference | `endpoint` A5\|A6, `filters` or reference, `rowCount` |
| `ACCESS_DENIED` (01) | DENIED | path | `@PreAuthorize` and `includePii` without `reports.export.pii` |

Actor id/username, time, correlation id and client IP are the standard columns (BUS-03.4 "actor, time"). Never cell values.

## 8. Integrations / ports

None. All data is local (BRD §11 systems are not involved); no NFR-AVAIL degradation path is needed.

## 9. Test plan (Testcontainers MySQL, `R__test_users_05_business.sql`, mutable test `Clock`)

**Deferred by user decision 2026-11-27** (CLAUDE.md): tasks are done on compile + `ArchitectureTest` + the named manual checks; these
tests are recorded in `docs/testing/test-plan.md` §3.5 by the last build task and written when the deferral ends.

| Test | Proves | BRD |
|---|---|---|
| `ReportPeriodTest` (unit) | presets, custom, defaults, from > to, > 366 d, future `to`, preset + from → 400; IST midnight edges | BUS-01.3, XC-05 |
| `CaseMetricsIT` | M1–M6 equal hand-counted ground truth on the seed; reopened case (OQ 3); category top-level expansion; severity/caseType filters; QUEUE vs ORGANISATION scope | BUS-01.1/01.5, §8 |
| `CaseTrendIT` | zero-filled buckets; 23:50 vs 00:10 IST land in different days; `openAtEnd` equals M4 at each day end; today bucket partial | BUS-01.2/01.4, BUS-02.4 |
| `CaseDistributionIT` | leaf × severity counts; every active category present with zeros; payload has no reference/name/MSISDN | BUS-02.1/02.3/02.4 |
| `ReportCaseListIT` | filters; each `metric` total equals the A1 tile; sort whitelist; masked MSISDN; customer fields only with `.pii`; `REPORT_PII_VIEWED` | BUS-02.2, BUS-03.1/03.2 |
| `ReportCaseHistoryIT` | lifecycle timestamps; no NOTE rows; whitelisted details; free text only with `.pii`; unknown → 404 | BUS-03.2, BR-03/04 |
| `CaseExportIT` | base vs PII columns; `includePii` without `.pii` → 403 + DENIED, no body; > max-rows → 422 + FAILED audit; 11th export/hour → 429 + `Retry-After`; audit details (filters, rowCount, fileType, columns); count = rows under a concurrent insert (snapshot) | BUS-03.3/03.4, XC-06 |
| `CsvWriterTest` (unit) | BOM, CRLF, quoting, `=`/`+`/`-`/`@`/TAB/CR prefix, IST timestamps | BUS-03.3, NFR-SEC |
| `ReportsAuthzIT` | A1–A7: anonymous 401; CUSTOMER, INBOUND_AGENT, REACTIVATION_APPROVER → 403; OUTBOUND_AGENT → 200 on A1–A4 (QUEUE) and 403 on A5–A7; SUP001 → ORGANISATION; BUS001 → 200 except `includePii` 403; AUD001 all 200; A7 without CSRF → 403 | BR-10, XC-02 |
| `ReportPerfIT` (nightly, 1 M rows) / `EXPLAIN` checks | P95 ≤ 500 ms A1–A6; no full scan | NFR-PERF |
| `ArchitectureTest` (extended) | only the two new edges; `CaseReportRepository` module-private | NFR-MAINT |

## 10. Open questions (defaults used until answered)

**Needs the user's decision at approval:**

| # | Question | Default |
|---|---|---|
| 1 | Outbound "operational view" (§8): which cases do outbound aggregates cover? | Agent: own queue scope S (own + team + pool); supervisor (`case.assign.any`): organisation. Same metrics, no audit view or export |
| 2 | Metric definitions (BUS-01.1/01.5) | M1–M3 flows in the period; M4–M6 backlog snapshot at the period end (any creation date) |
| 6 | Export limits | Synchronous CSV stream, ≤ 50 000 rows (else 422, narrow the filters), ≤ 10/user/hour, ≤ 2 concurrent |
| 8 | PII export columns (§14 #11) | Opt-in `includePii` with `reports.export.pii`: customer ref, name, account ref, full contact MSISDN; never email/address/free text |

**Other questions:**

| # | Question | Default |
|---|---|---|
| 3 | Reopened cases in past-period metrics | Accepted approximation (§3 note); exact replay from `case_activity` later |
| 4 | Default dashboard period | `LAST_7_DAYS`; audit list/export 3 months (BR-05) |
| 5 | Export formats | CSV only |
| 7 | Rate limiter per instance | Accepted until multi-instance (06), as 03 OQ 15 |
| 9 | Non-PII exports and lists show the masked MSISDN | Yes, `******` + last 4 (needed to tell cases apart in support calls); drop it if business prefers |
| 10 | General audit-log browsing (logins, reactivations, payments) | Not in 05; only case-related audit history (BUS-03.2) |
| 11 | Audit screen views of customer fields | `REPORT_PII_VIEWED` for every A5 page / A6 view that returns them |
| 12 | Data freshness | Live queries, no cache: `generatedAt` is the freshness stamp, zone `Asia/Kolkata` |
| 13 | Operational-view drill-down | FE opens the 04 queue (O2) with created window + category + severity + open statuses / overdue; M2/M3 tiles are not drillable there |
| 14 | Business "optional supervisor" assign (§8, 01 OQ 6) | Not granted in 05 |
| 15 | Payment / plan aggregates (§8 "Aggregate only") | Not in 05 (BUS-01..03 name only case metrics) |
| 16 | Category filter on inactive categories | A4 lists active ones; historical cases of inactive categories still count under their code in A3/A5 |

## 11. Errata

| # | Date | Change | Why |
|---|---|---|---|
| 05-E1 | 2026-11-29 | V12 adds `ix_cases_backlog (resolved_at, created_at, severity, sla_due_at)`; A1 splits M1 (range on `created_at` in W) from one M4–M6 backlog statement on `resolved_at IS NULL OR resolved_at >= :A`; A1 ≤ 4 statements (§2, R1, §6 Performance) | Found in B3 `EXPLAIN`: M4–M6 count cases of any creation date, so a bound of `created_at < :E` on `ix_cases_report` reads every case (full range at 1 M cases, NFR-PERF). The backlog predicate on an index leading with `resolved_at` reads only the open cases. V12 is not merged yet, so it is amended in place (dev DBs: `flyway repair` of the V12 checksum) |
