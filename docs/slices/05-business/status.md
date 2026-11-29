# Slice 05-business — status

| Gate | Backend | Frontend |
|---|---|---|
| Design | ☑ `docs/design/05-business/backend.md` + `openapi.yaml` — **Approved** rev 1 2026-11-29 (branch `design/05-business`; `check-docs.sh` green 2026-11-29) | ☐ `docs/design/05-business/frontend.md` — to design (may run in parallel with the BE build, own worktree) |
| Approved by user | ☑ 2026-11-29 (OQ 1, 2, 6, 8 as recommended; other defaults) | ☐ |
| Tasks planned | ☑ B1–B9 confirmed 2026-11-29 | ☐ |
| Built | ☐ branch `slice/05-business-be` | ☐ branch `slice/05-business-fe` |
| Checks green | ☐ | ☐ |
| Review clean (no open High) | ☐ `review.md` | ☐ `review-frontend.md` |
| PR | ☐ #… | ☐ #… |
| Merged (by user) | ☐ | ☐ |

## Tasks — backend (refs are `backend.md` sections / rules / endpoints)

Paths: main code under `backend/src/main/java/com/telecom/support/`, migrations/seed under `backend/src/main/resources/db/`, tests under
`backend/src/test/…`. **Tests are deferred** (user decision 2026-11-27, CLAUDE.md): each task is done when it compiles,
`ArchitectureTest` passes (`bash scripts/check-backend.sh`) and its named manual check passes on the dev JAR (`curl` with a dev
session as BUS001, AUD001, OUT001, OUT003, SUP001, IN001 or a customer; or SQL on the dev DB). The §9 tests (incl. the forbidden-role
case of every endpoint) are listed in `docs/testing/test-plan.md` §3.5 by B9. No new permission. New module `analytics` with edges
`analytics → servicecase`, `analytics → identity` (§1).

| # | Task | Files (≤ ~5) | Design ref | BRD IDs | Done when | ☐/☑ |
|---|---|---|---|---|---|---|
| B1 | V12 indexes + dev/test seed | `db/migration/V12__analytics.sql`, `db/seed/R__05_business.sql`, test-data `R__test_users_05_business.sql`, `SchemaIT` / `SchemaV3toV6IT` expectations (V12 in the migration list) | §2 | BUS-01..03, NFR-PERF | dev JAR starts on a **fresh** dev DB and on the existing one (V12 applied, seeds load twice without duplicates, V11 CHECKs hold); `SHOW INDEX FROM cases` lists `ix_cases_closed`, `ix_cases_report`, `ix_cases_backlog` (E1); `check-backend.sh` green | ☐ |
| B2 | `analytics` skeleton: period, window, properties, module edge | `analytics/{ReportPeriod,ReportWindow,AnalyticsProperties}.java`, `application.yml` (`app.reports.export.*`), `ArchitectureTest` (`"analytics", Set.of("servicecase", "identity")`) | §1, §3 Period, §3.1 Size/Rate | BUS-01.3, XC-05, NFR-MAINT | compile + `ArchitectureTest` green; `ReportPeriod` reviewed against §3 (presets, CUSTOM defaults, from > to / > 366 d / future `to` / preset + from → 400, transition guard) | ☐ |
| B3 | servicecase reporting API: metrics M1–M6 | `servicecase/{CaseReporting,CaseReportRepository,ReportScope,CaseReportQuery}.java`, `servicecase/OutboundScope.java` (shared scope-S fragment) | §3 M1–M6, R1, §6, §6.1 | BUS-01.1, BUS-01.5, §8 | compile + `ArchitectureTest` green (`CaseReportRepository` module-private); `EXPLAIN` of the summary, M2 and M3 statements on the dev DB uses `ix_cases_report` (M1) / `ix_cases_backlog` (M4–M6, E1) / `ix_cases_status_resolved` / `ix_cases_closed` (no `type=ALL` on `cases`), pasted in the PR | ☐ |
| B4 | A1 summary + A4 categories + filter validation | `analytics/{ReportFilterValidator,AnalyticsService,AnalyticsController}.java`, `servicecase/CaseReporting.java` (`categories`) | R1, R4, §4, A1, A4 | BUS-01.1/01.3/01.4, BUS-02.1, BR-10 | as BUS001 `GET /analytics/case-summary?period=LAST_30_DAYS` returns the six counts matching hand SQL on the dev DB, `scope=ORGANISATION`, `timeZone=Asia/Kolkata`, `generatedAt`; as OUT003 counts exclude OUTBOUND_N-owned cases (`scope=QUEUE`), as SUP001 `ORGANISATION`; `categoryCode=NOPE` → 400; IN001 → 403 | ☐ |
| B5 | A2 trend + A3 distribution + completeness | `servicecase/{CaseReporting,CaseReportRepository}.java`, `analytics/{AnalyticsService,AnalyticsController}.java` | R2, R3, R4, A2, A3 | BUS-01.2, BUS-02.1/02.3/02.4 | `period=LAST_7_DAYS` trend has 7 buckets, today `partial: true`; seeded 23:50 and 00:10 IST cases fall on different dates; last `openAtEnd` equals A1 `open`; distribution lists every active category (zeros included) and holds no reference/name/MSISDN; a period before the first case → `BEFORE_FIRST_CASE`, `empty: true` | ☐ |
| B6 | A5 audit case list + drill-down metric + PII-view audit | `servicecase/{CaseReporting,CaseReportRepository}.java`, `analytics/{CaseReportService,ReportController}.java` | R5, R6, R8, A5 | BUS-02.2, BUS-03.1/03.2, NFR-PRIV | as BUS001 `GET /reports/cases?period=LAST_30_DAYS&metric=OVERDUE` `totalItems` equals A1 `overdue`; rows have lifecycle timestamps, `firstAssignedAt`, masked MSISDN and no customer fields; as AUD001 rows add `customerRef`/`customerName` and one `REPORT_PII_VIEWED` row is written; bad sort key → 400; OUT001 → 403 | ☐ |
| B7 | A6 case history + audit read API | `audit/{AuditService,AuditRepository}.java` (`forEntity`), `servicecase/CaseReporting.java` (`history`), `analytics/{CaseReportService,ReportController}.java` | R7, R8, A6 | BUS-03.2, BR-03, BR-04 | as BUS001 a seeded reassigned + resolved case shows CREATED/ASSIGNED/STATUS_CHANGED entries with names, `CASE_ASSIGNED`/`CASE_STATUS_CHANGED` audit entries without `reason`/`remarks`, no NOTE text; as AUD001 `reason`/`remarks` present + `REPORT_PII_VIEWED`; unknown reference → 404 | ☐ |
| B8 | A7 CSV export (stream, limits, audit) | `analytics/{CaseExportService,CsvWriter,ExportGate,ReportController}.java`, `servicecase/CaseReportRepository.java` (`count`, `exportPage`) | §3.1, §7, A7 | BUS-03.3, BUS-03.4, XC-06, NFR-PRIV | as BUS001 the export opens in a spreadsheet (BOM, header, IST times), its row count equals A5 `totalItems`, no customer columns; `includePii: true` → 403 + `ACCESS_DENIED`; as AUD001 with `includePii` the 4 PII columns appear; the seeded customer named `=1+1` exports as `'=1+1`; `app.reports.export.max-rows: 5` → 422 `export_too_large` + `REPORT_EXPORT_FAILED`; 11th export within the hour → 429 + `Retry-After`; every export has one `REPORT_EXPORTED` row with filters, rowCount, columns, fileType CSV | ☐ |
| B9 | Authz sweep, 00-overview rev 5 note, traceability, deferred tests | `docs/requirements/traceability.md`, `docs/testing/test-plan.md` (§3.5 rows for §9), `docs/design/00-overview.md` (§1 rev 5 line: analytics edges, only if approved with this design) | §4, §9 | BR-10, XC-02, all | A1–A7 probed: anonymous 401; customer, IN001 → 403 on all; OUT001 → 200 A1–A4, 403 A5–A7; BUS001 → 200 all (A7 without PII); A7 without CSRF → 403; `check-backend.sh` green; slice 05 rows `Built` | ☐ |

## Tasks — frontend

To design: `docs/design/05-business/frontend.md` (dashboard tiles + trend + distribution with accessible table alternatives, period
picker, freshness/zone line, zero/partial states, drill-down to the audit list or the 04 queue, audit list + case history, export
dialog with the PII opt-in and confirm step). Starts from the approved `backend.md` + `openapi.yaml`.

| # | Task | Files (≤ ~5) | Design ref | BRD IDs | Done when | ☐/☑ |
|---|---|---|---|---|---|---|
| F1 | (after the frontend design is approved) | | | | | ☐ |

## Handoff (rewrite after every task, ≤ 5 lines)
- Done: backend design + openapi written 2026-11-29 on `design/05-business` (Draft — Proposed); `check-docs.sh` green; traceability rows `Proposed`.
- Next: user reviews and approves `backend.md` (decide OQ 1, 2, 6, 8 or accept defaults) → B1–B9 confirmed → build on `slice/05-business-be`; FE design may start in parallel.
- Blockers / open questions: none blocking; 16 OQs carry defaults (backend.md §10). Tests deferred (user, 2026-11-27).
