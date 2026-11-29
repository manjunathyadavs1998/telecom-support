-- V12: analytics indexes (design 05-business backend §2). Module: servicecase (owns cases). BRD BUS-01..03, NFR-PERF.
-- No new table: metrics are live read-only queries. ix_cases_closed serves the closed flow (M3); ix_cases_report the created
-- flow (M1) and the distribution (D1); ix_cases_backlog the backlog at A (M4-M6, trend baseline) via
-- resolved_at IS NULL OR resolved_at >= :A, so only open cases are read (erratum 05-E1). No permission change (analytics.read, audit.read,
-- reports.export, reports.export.pii exist since V2).

CREATE INDEX ix_cases_closed ON cases (closed_at);
CREATE INDEX ix_cases_report ON cases (created_at, resolved_at, severity, category_id, sla_due_at);
CREATE INDEX ix_cases_backlog ON cases (resolved_at, created_at, severity, sla_due_at);
