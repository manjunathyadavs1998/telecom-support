# 06 Production readiness — backend design

- Status: **Approved** (revision 1) · Date: 2026-11-29 · approved by user 2026-11-29: OQ 1 single instance, OQ 3 lift test deferral in 06, OQ 4 providers in a later 06b; frontend test tasks F1–F7 may run without a 06 `frontend.md` (tests only, user-confirmed); other OQ defaults (design review skipped)
  (relayed 2026-11-29): OQ 1 single instance, OQ 3 lift test deferral in 06, OQ 4 providers in a later 06b; other OQ defaults
- BRD: §15 phase 6 (security, performance, accessibility, integration testing → sign-offs), NFR-SEC, NFR-PERF, NFR-AVAIL, NFR-OBS,
  NFR-REL, NFR-PRIV, NFR-MAINT, XC-09, §11, §12, §14 #12 (email channel), carried-over items of slices 01–05
- Conventions: [`../00-overview.md`](../00-overview.md) (rev 5; this design proposes rev 6, §6) · Contract: [`openapi.yaml`](openapi.yaml)
  (one new endpoint, C1). Actuator, probes, metrics, headers and profiles are **configuration, not API**: they are not in any openapi file.

## 1. Scope

**In:** hardened profiles (`hardened` group shared by `prod` and a new `staging`), secrets and startup guards, security headers/CSP and
cookie/session review, the **single-instance deployment constraint** (P6), health/readiness probes, Prometheus metrics, JSON logs with
correlation id, the frontend error/web-vitals intake (01 FE OQ 8/10), SMTP email for notifications and email OTP (§14 #12, closes 02 OQ 11,
03 OQ 9, 04 OQ 8), `@InMemoryAdapter` marker for `ProdAdapterCheck` (03 C11), DB users/migration/backup safety (01 C12), container image,
a 1-instance staging stack, CI pipeline, load test of the P95 budgets (incl. 05 A1–A6 at 1 M cases), security scans, 04 review Lows #5
(erratum) and #8, and **the deferred automated tests of slices 03–05** (test-plan §3.3–§3.5; deferral lifted, §9.2).

**Out:** real IdP/MFA, SMS, payment gateway and provisioning adapters (sub-slice **06b**; `prod` stays blocked by `ProdAdapterCheck` until
then, `staging` runs the mocks), a shared rate-limit store (upgrade path, P6), legal/compliance and UAT sign-offs (BRD §12, §15: process,
not code), retention periods for business records (OQ 6), the frontend product work (§11 inputs; the deferred FE *tests* are in §9.2).

## 2. Data model

No migration and no schema change in slice 06 (the next free number stays V13).

## 3. Production rules

| # | Rule | Enforced where | BRD |
|---|---|---|---|
| P1 | **Profiles.** `spring.profiles.group: { prod: [hardened], staging: [hardened] }`. `application-hardened.yml` holds today's `application-prod.yml` cookie settings plus P3–P8 config; `application-prod.yml` keeps prod-only values; `application-staging.yml` enables the mock adapters and logs `STAGING: mock adapters active` at WARN on start. `dev`/`e2e` never combine with `hardened` | `application-*.yml`, `ProfileGuard` | NFR-SEC |
| P2 | **Startup guards.** `hardened`: every current `prod` check of `ProfileGuard` except the mock flags, plus non-blank `DB_PASSWORD`, `spring.mail.host`, non-empty `app.security.trusted-proxies` (behind the TLS proxy every client would otherwise share its address, 00-overview §5), `spring.flyway.user` set (P9). `prod` only: mock flags refused (as today) and `ProdAdapterCheck` | `ProfileGuard`, `ProdAdapterCheck` | NFR-SEC, NFR-AVAIL |
| P3 | **Secrets** come only from environment variables injected by the platform's secret store; none in the image, the repo or logs. Required under `hardened`: `DB_URL`, `DB_USERNAME`, `DB_PASSWORD`, `FLYWAY_USER`, `FLYWAY_PASSWORD`, `OTP_HMAC_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `PAYMENT_RETURN_URL_BASE`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `MAIL_FROM`, `TRUSTED_PROXIES`. Effective rate limits are logged at INFO on start (as 01 FC9) | config, `ProfileGuard` | NFR-SEC |
| P4 | **Headers** (all responses incl. errors and static files, `hardened` and dev): `Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` (OQ 8); `Referrer-Policy: same-origin`; `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()`; `X-Content-Type-Options: nosniff`; `X-Frame-Options: DENY`; `Cache-Control: no-store` on `/api/**` (Spring default kept). `hardened` only: `Strict-Transport-Security: max-age=31536000; includeSubDomains` on every response (TLS ends at the proxy, so not gated on `request.isSecure()`). No CORS mapping (same origin, ADR 0001) | `SecurityConfig.headers(...)` | NFR-SEC |
| P5 | **Cookies/session review** (no change, verified in B2): `SESSION` HttpOnly, Secure (hardened), SameSite=Lax; `XSRF-TOKEN` Secure (hardened), SameSite=Lax; idle 30 min, absolute 12 h, id rotated on login (ADR 0003, 01 §4.3). `CurrentUser` stays Java-serialized; the deploy runbook purges `SPRING_SESSION*` when its shape changes (01 C11, OQ 7) | runbook | NFR-SEC, NFR-REL |
| P6 | **Deployment constraint: one application instance per environment** (OQ 1). The in-memory limiters stay as built: login L1–L3 (01), lookup 30/min (03 OQ 15), webhook 60/min per IP (02), `ExportGate` 10/user/h + 2 concurrent (05 §3.1), C1 60 events/user/min (new, same pattern). **If scaled out** each limit multiplies by the instance count and resets per instance, the export concurrency cap becomes per instance, and a login/lookup throttle can be bypassed by spreading requests. What already works with N instances: sessions (JDBC), idempotency, OTP/KBA limits (DB rows), the 8 jobs (guarded claims, P11), bookmarks (DB rows). **Upgrade path:** before running a second instance, design a shared store (a MySQL counter table keyed by hashed subjects, or Redis) as its own design change. Limits reset on restart (accepted). Deploys are stop/start (no rolling update): short downtime, announced; `/readyz` gates traffic | `deploy/staging.md`, runbook (the instance count is a platform setting; no code guard) | NFR-SEC, NFR-AVAIL |
| P7 | **Probes and metrics.** `hardened`: `management.server.port=8081` (not routed by the proxy) exposing `health`, `info`, `prometheus`; `management.endpoint.health.probes.enabled=true` and `add-additional-paths=true`, so the proxy/orchestrator uses `GET /livez` (process only) and `GET /readyz` (process + `db`) on 8080; `show-details=never` everywhere. dev/e2e keep `/actuator/health` on 8080 (01 contract unchanged) | `application-hardened.yml`, `ManagementSecurityConfig` | NFR-OBS, NFR-AVAIL |
| P8 | **Logs.** `hardened`: `logging.structured.format.console=ecs` (one JSON object per line, MDC `correlationId` included, `service.name`, `service.version` from build info). Stdout only. Existing rules unchanged: no passwords, session ids, CSRF tokens, OTPs, card data; PII masked (00-overview §5) | `application-hardened.yml` | NFR-OBS, NFR-PRIV |
| P9 | **DB users and migrations.** Flyway runs as `FLYWAY_USER` (DDL + `TRIGGER`; the server has `log_bin_trust_function_creators=1` set by the DBA, 01 C12, OQ 2); the app runs as `DB_USERNAME` with `SELECT, INSERT, UPDATE, DELETE` only. JDBC URL requires TLS (`sslMode=VERIFY_IDENTITY`). `spring.flyway.{clean-disabled=true, validate-on-migrate=true, out-of-order=false}`. Migrations stay **backward compatible with the previous release** (rollback = redeploy N-1 on schema N); destructive steps ship one release later | config, `ProfileGuard`, review checklist | NFR-REL, NFR-INTEG |
| P10 | **Backup/restore.** Nightly full backup + continuous binlog for point-in-time recovery, encrypted at rest (storage-level) and in transit; quarterly restore drill on staging; target RPO 15 min / RTO 4 h (OQ 5). A backup is taken before every release's migration | runbook, `scripts/db-restore-drill.sh` | NFR-SEC, NFR-AVAIL |
| P11 | **Shutdown and jobs.** `server.shutdown=graceful`, `spring.lifecycle.timeout-per-shutdown-phase=30s`. The 8 `@Scheduled` jobs keep their guarded updates/claims (02 §3.1, 03 R16, 04 R8, 01 §6.1), which also make the P6 upgrade path safe; no job lock is added | existing jobs | NFR-REL |
| P12 | **04 erratum E1 (review #5):** O11 `DELETE /outbound/bookmarks/{reference}` returns 204 for an unknown reference too (no existence oracle). Applied to `04-outbound/backend.md` §11 + `openapi.yaml` (remove 404) in B11. **04 review #8:** 03 I10 passes only `createdByUserId` to `owners(...)` (one `displayNames` query) | `BookmarkService`, `AgentCaseQueryService` | OUT-06, NFR-SEC, NFR-PERF |

## 4. Authorization and scope

| Endpoint / action | Permission | Record scope rule |
|---|---|---|
| C1 `POST /api/v1/client-events` | `isAuthenticated()` (as 01 `/auth/me`; not a business action, no §8 permission) | the actor's own events; user id from the principal only |
| `/livez`, `/readyz` (8080) | `permitAll` | no data (`show-details=never`) |
| Management port 8081 (`health`, `info`, `prometheus`) | `permitAll` in `ManagementSecurityConfig`; protected by network isolation (OQ 10) | no business data, no PII tags |

## 5. Endpoints (details in openapi.yaml)

| # | Method | Path | Permission | Idempotent | Response / errors |
|---|---|---|---|---|---|
| C1 | POST | `/api/v1/client-events` | authenticated | no (telemetry, not create/payment/reactivation) | 202 empty; 400 validation, 401, 403 (CSRF), 413, 429 + `Retry-After` |

C1 body: `{ events: [1..20] }`, each `{ type: ERROR | WEB_VITAL, name, route, occurredAt, correlationId?, message?, value?, rating? }`.
`route` is the SPA route pattern (`^/[A-Za-z0-9/:_-]{0,120}$`, no query string), `message` ≤ 500 chars, `value` ≥ 0. Nothing is stored in
the DB: ERROR → one WARN log line per event (route, name, truncated message, the event's `correlationId` as `clientCorrelationId`, the
actor id); WEB_VITAL → `app.client.web_vitals{name}` distribution summary (`name` ∈ LCP, INP, CLS, FCP, TTFB, else 400). Limit: 60 events
per user per minute, in memory (P6) → 429. The FE must never put PII or user-typed text in `message` (§11).

## 6. Components

| Component (package) | Responsibility |
|---|---|
| `ProfileGuard` (common), `application-{hardened,prod,staging}.yml`, `application.yml` (groups) | P1–P3, P7–P9 |
| `SecurityConfig` (identity, headers), `ManagementSecurityConfig` (common.web) | P4, P5, P7 |
| `ScheduledJobMetrics` (aspect), `PortCallMetrics` (aspect), `AppMetrics` (new `common.metrics`) | §6.1 meters; `spring-boot-starter-aop`, `micrometer-registry-prometheus`; existing limiters call `AppMetrics.rateLimited(limiter)` |
| `ClientEventController`, `ClientEventRequest`, `ClientEventRateLimiter` (common.web) | C1 |
| `EmailSender` port, `SmtpEmailSender`, `SmsSender` port, `MockSmsSender` (new `common.messaging`) | plain-text email over SMTP (STARTTLS required under `hardened`); SMS stays a stub until 06b |
| `ChannelNotificationSender` (notification), `ChannelVerificationCodeSender` (customer) | route EMAIL → `EmailSender`, SMS/MSISDN → `SmsSender`; templates `notification/templates/*.txt` (reference + times only) and an OTP template (code only, never logged) |
| `@InMemoryAdapter` (common), `ProdAdapterCheck` | marker on every mock (`MockPaymentGateway`, `MockPlanProvisioning`, `MockProvisioningClient`, `MockNotificationSender`, `MockVerificationCodeSender`, `MockSmsSender`); the check refuses `prod` when a port's only beans carry it. `PORTS` adds `SmsSender`, `EmailSender` |

New `common` sub-packages depend on nothing but `common`; feature modules may use them (00-overview §1 rev 6 proposal).

### 6.1 Metrics (Prometheus names; tags are bounded enums, never ids or PII)

| Meter | Tags | Alert (in `deploy/monitoring/alerts.yml`) |
|---|---|---|
| `http.server.requests` (histogram, SLO 500 ms) | uri template, method, status | P95 of GET `/api/v1/**` > 500 ms for 10 min; 5xx rate > 1 % for 5 min |
| `app.jobs.runs` counter, `app.jobs.last_success` gauge (epoch s) | `job`, `outcome` | no success for 3× the job interval |
| `app.ratelimit.rejections` | `limiter` (`LOGIN_IP`, `LOGIN_PAIR`, `LOOKUP`, `WEBHOOK_IP`, `EXPORT`, `CLIENT_EVENTS`) | login rejections spike |
| `app.port.calls` timer | `port`, `outcome` (`OK`, `UNAVAILABLE`, `TIMEOUT`, `REJECTED`) | UNAVAILABLE/TIMEOUT > 20 % for 5 min (NFR-AVAIL) |
| `app.client.web_vitals`, `app.client.errors` | `name` | LCP P75 > 2.5 s for 1 h |
| `hikaricp.connections.*`, `jvm.*` (Boot defaults) | pool | pool usage > 80 % for 5 min; instance down (`up == 0`) for 2 min |

## 7. Audit actions

None new.

## 8. Integrations / ports

| Port | 06 adapter | Failure mode (NFR-AVAIL) |
|---|---|---|
| `EmailSender` (new) | `SmtpEmailSender` (Spring Mail; Mailpit in dev/staging) | `DeliveryException` → notification retry/backoff (03 R16) or OTP 503 (02 R3), unchanged |
| `SmsSender` (new) | `MockSmsSender` only → `prod` blocked | as above |
| `PaymentGateway`, `PlanProvisioning`, `ProvisioningClient` | mocks only (`staging`); real adapters in 06b (incl. 02 C6 idempotent apply) | unchanged |
| Identity provider / MFA (§11) | none; local users (01) | 06b |

## 9. Test plan (deferral lifted in 06, OQ 3)

From slice 06 on, a task is done only when its named tests pass (CLAUDE.md definition of done; the "Temporary" deferral line is removed
by the close-out task B17). Every protected endpoint has a forbidden-role and an anonymous case.

### 9.1 Slice 06 tests

| Test | Proves | BRD |
|---|---|---|
| `ProfileGuardIT` (extended) | `staging`/`prod` refused without each P3 variable (message names it); `prod` refuses mocks, `staging` accepts them; `prod,e2e`, `staging,dev` refused | NFR-SEC |
| `ProdAdapterCheckIT` (extended) | `@InMemoryAdapter`-only port → refused, named; a real adapter + the mock → accepted; `SmsSender`, `EmailSender` covered | NFR-AVAIL |
| `SecurityHeadersIT` | P4 headers on `/`, a static asset, `/api/v1/auth/me` 401, a 404 and a 500 probe; HSTS only under `hardened`; no `Access-Control-*` on a cross-origin preflight; cookie flags under `hardened` (`ProdCookieIT` kept) | NFR-SEC |
| `ManagementEndpointsIT` | `hardened`: `/livez` 200, `/readyz` 200 then 503 with the DB container paused; 8081 serves `prometheus` with `app_jobs_runs_total`; 8080 `/actuator/prometheus` → 404 | NFR-OBS, NFR-AVAIL |
| `StructuredLogIT` | under `hardened` every log line parses as JSON with `correlationId` equal to the response header; an OTP flow leaves no code, password or `SESSION=` in the captured output | NFR-OBS, NFR-PRIV |
| `ClientEventIT` | anonymous 401; no CSRF 403; 21 events 400; unknown vital 400; 61st event/min 429 + `Retry-After` (mutable clock); 202 writes one WARN per ERROR, message cut at 500 | NFR-OBS |
| `SmtpEmailSenderIT` (Mailpit Testcontainer), `ChannelSenderIT` | mail delivered with the template text; SMTP down → `DeliveryException` without the address; EMAIL routed to SMTP, SMS to `MockSmsSender`; OTP code absent from logs | §14 #12, NFR-PRIV |
| `JobMetricsTest`, `PortCallMetricsTest` | each job run increments `app.jobs.runs`; a mock `UNAVAILABLE` call records `outcome=UNAVAILABLE`; no id/MSISDN tag | NFR-OBS |
| `BookmarkIT` (from 04, incl. erratum E1), `AgentCaseQueryIT` (one `displayNames` call) | P12 | OUT-06.1, NFR-PERF |
| Non-automated evidence | k6 report (P95 ≤ 500 ms per read endpoint, 05 A1–A6 at 1 M cases), ZAP/Trivy/gitleaks clean, restore drill, Flyway V1→V12 timing on the perf DB | NFR-PERF, NFR-SEC, NFR-REL |

### 9.2 Deferred tests written in 06 (oracle: each slice's approved design §9 / frontend.md §7; test-plan §3.3–§3.5)

| Slice | Backend (P0 first) | Frontend (P0 first) |
|---|---|---|
| 03 | E1 KBA concurrency + lock order (`IdentityCheckConcurrencyIT`), E2 late restore (`ReactivationLateRestoreIT`), time mapping on a non-UTC JVM (`InstantMappingIT`) | `navConfig.test.ts` (02–05 children), `routes.test`, `verificationState.test`, `logout.test` (store cleared), `verifyPanel.test`, `workspaceFrame.test`; P1 `listControls.test`, `inboundText.test`, `statusLabel.test` |
| 04 | `OutboundAuthzIT` (O1–O13 × CUSTOMER/INBOUND/BUSINESS 403, anonymous 401), `SchemaV11IT`, `ProfileGuardIT` (auto-close cron), `CaseClaimIT`, `CaseReassignIT`, `CaseLifecycleTest`, `CaseStatusIT`, `CaseNoteIT`, `OutboundQueueIT`, `OutboundCaseDetailIT`, `CaseAutoCloseJobIT`, `BookmarkIT` | `outboundRoutes.test`, `queueParams.test`, `queuePage.test`, `caseDetail.test`, `statusDialog.test`, `reassignDialog.test`, `noteComposer.test`, `bookmarks.test` |
| 05 | `ReportAuthzIT` (A1–A7 forbidden-role matrix), `ReportPeriodTest`, `CaseMetricsIT`, `CaseReportIT`, `CaseExportIT`, `CsvWriterTest`; P1 `CaseTrendIT`, `CaseDistributionIT` | `reportRoutes.test`, `drillDown.test`, `auditList.test`, `caseHistory.test`, `exportDialog.test`, `download.test`; P1 `reportParams.test`, `analyticsPage.test` |
| e2e (P1, nightly) | — | `outbound.spec`, `business.spec` at 3 viewports with axe (after the e2e JAR hang, test-plan §5.2, is fixed) |

A test that fails because the code deviates from its approved design is a defect: fix the code (or raise a design erratum), never the
assertion. CI (B13) runs `check-backend.sh` and `check-frontend.sh ci typecheck lint test gen:api:check` on every PR.

## 10. Open questions

**Answered by the user (relayed 2026-11-29):** OQ 1 one instance per environment (P6) · OQ 3 the test deferral is lifted in 06 (§9) ·
OQ 4 real providers in a later sub-slice 06b; `staging` may run mocks, `prod` refuses them; SMTP email is real now (Mailpit in dev).

**Defaults standing (user accepted the recommended defaults):**

| # | Question | Default |
|---|---|---|
| 2 | Hosting target? | Platform-neutral OCI image + env vars; managed MySQL 8.4 with `log_bin_trust_function_creators=1` in its parameter group and a separate Flyway user (P9) |
| 5 | RPO / RTO? | RPO 15 min (binlog PITR), RTO 4 h; to be confirmed by operations |
| 6 | Retention/deletion periods (NFR-PRIV, DPDP)? | No deletion of business records until compliance sets periods; existing transient purges only |
| 7 | Session serialization (01 C11)? | Keep Java serialization; runbook purges `SPRING_SESSION*` on a `CurrentUser` shape change |
| 8 | CSP `style-src 'unsafe-inline'`? | Allowed for styles only; scripts never inline. FE design confirms or removes it |
| 9 | Client-events intake (C1) now? | Yes, authenticated users only |
| 10 | Metrics/info auth? | Management port 8081 reachable only from the monitoring network; no auth |
| 11 | Where does the load test run? | The staging stack (1 instance) for budget evidence; repeat on the target platform before go-live |
| 12 | CI platform? | GitHub Actions, Linux runners (frontend tooling in containers) |

OQ 13 (fixed-window burst) is void: no shared store in 06.

## 11. Inputs for a later `06-prod/frontend.md` (not designed here)

Full axe sweep + keyboard + screen-reader pass on the top journeys at 3 viewports (NFR-A11Y, XC-08, test-plan §3.6); Lighthouse CI LCP ≤ 2.5 s
and per-route bundle budgets (NFR-PERF); web-vitals + error reporting client for C1 without PII; CSP compatibility (OQ 8); 03 FE review Lows #5
(clear `inboundSessionStore` on auth change), #6 (route-handle titles), #10 (stale "no match" message); Node image pin ≥ 22.15 (01 FC10); CI
builds `dist` before `-Pfrontend package` (01 FC11, done by B13).
