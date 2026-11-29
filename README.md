# Telecom Customer Support

A **modular monolith** for a postpaid/prepaid telecom operator's customer support: one Spring Boot 3.5 application (Java 21)
serves the REST API (`/api/v1/**`) and the React single-page app, backed by MySQL 8. It covers five business areas:

| Slice | Area | Who uses it |
|---|---|---|
| 01 | Foundation: sign-in, roles and permissions, navigation, errors, audit log | everyone |
| 02 | Customer portal: profile, plan change, promotions, service requests, bills and payments | customers |
| 03 | Inbound workspace: customer search, identity check, billing, cases, temporary reactivation | inbound agents |
| 04 | Outbound workspace: case queue, claim/assign, status lifecycle, notes, bookmarks | outbound agents, supervisor |
| 05 | Business analytics and audit: dashboard, drill-down, audit case list, case history, CSV export | analysts, auditors (+ outbound "operational view") |

> **Status (2026-11-29): development paused for the demo.** Slices 01–05 are built. Everything is on the branch
> **`handoff/demo`** (all merged work + the slice 05 frontend from PR #37 + this README + the demo database snapshot).
> Slice 06 (production readiness) is not started. Automated tests for slices 03–05 are deferred (see `docs/testing/test-plan.md`).

---

## 1. What you need on the presentation machine

| Tool | Version | Notes |
|---|---|---|
| Git | any recent | On Windows use **Git Bash** for every command below |
| Docker Desktop | recent, running | Runs MySQL 8.4, and Node 22 for the frontend build (no local Node needed) |
| JDK | **21** (Temurin / Oracle) | `java -version` must say 21 |
| Internet | first build only | Maven and npm download dependencies once |
| Free ports | **3306** (MySQL), **8080** (app) | Stop any local MySQL first |
| RAM | ~4 GB free | The app runs with a 512 MB heap cap |

## 2. Get the code

```bash
git clone https://github.com/manjunathyadavs1998/telecom-support.git
cd telecom-support
git checkout handoff/demo
```

(After PR #37 is merged, `main` has the same application code; the database snapshot and this README live on `handoff/demo`.)

## 3. Configure and start the database

```bash
cp .env.example .env          # dev-only values; keep DB_USERNAME=telecom_app (the snapshot's triggers use it)
docker compose up -d          # starts MySQL 8.4 on 127.0.0.1:3306 (data in the docker volume "mysql-data")
docker compose ps             # wait until the mysql service shows "healthy"
```

`.env` holds the database name, the app user and passwords. The values in `.env.example` are for local development only;
change them if you like, but use the same file for every step below.

## 4. Load the data — choose ONE

### Option A (recommended for the demo): restore the exact snapshot

The snapshot `deploy/dev-data/telecom_support_dev.sql.gz` is a full copy of the development database taken on 2026-11-29:
all seeded data **plus everything created while testing** (cases, assignments, status changes, notes, payments, audit log).

```bash
bash scripts/restore-dev-data.sh
# expected: users=13  customers=9  cases=98  audit_events=356  migrations=22
```

Restore **before** starting the app the first time. Running it again later resets the database to the snapshot
(handy before a second presentation).

### Option B: fresh seed data only

Skip the restore. On first start, the app (dev profile) creates the schema with Flyway migrations `V1`–`V12` and loads the
repeatable dev seeds from `backend/src/main/resources/db/seed/` (`R__01…` to `R__05_business.sql`): the same users,
customers, plans, promotions, bills, payments and the ~60 analytics cases, with dates relative to "now". Cases created
during testing are not included.

## 5. Build and run the application

```bash
# 5.1 frontend: install + build inside a Linux Node container (output: frontend/dist)
bash scripts/check-frontend.sh ci build

# 5.2 backend: package one JAR that also serves the built frontend
cd backend
./mvnw -Pfrontend -DskipTests package          # first run downloads dependencies (a few minutes)
cd ..

# 5.3 run (dev profile = mock OTP, mock payment gateway, mock provisioning, Swagger UI)
set -a; . ./.env; set +a
java -Xmx512m -jar backend/target/support.jar --spring.profiles.active=dev --app.payment.return-url-base=http://localhost:8080
```

Wait for `Started SupportApplication`, then open **http://localhost:8080**.

| URL | What |
|---|---|
| http://localhost:8080 | The application (sign-in page) |
| http://localhost:8080/swagger-ui/index.html | API documentation (dev profile only) |

Stop the app with `Ctrl+C`; stop MySQL with `docker compose stop` (data is kept). `docker compose down -v` **deletes** the
database volume (then repeat step 4).

## 6. Credentials (dev / demo only)

**Password for every account: `Password@123`** · **OTP code (any verification): `123456`**

### Staff (sign in with the employee ID)

| Username | Name | Team | Roles | Main screens |
|---|---|---|---|---|
| `IN001` | Inbound Agent 1 | Inbound | INBOUND_AGENT | Customer search, customer workspace (overview, billing, cases, new request) |
| `IN002` | Inbound Agent 2 | Inbound | INBOUND_AGENT, REACTIVATION_APPROVER | Same as IN001 **+ temporary reactivation** |
| `OUT001` | Outbound Agent 1 | Outbound North | OUTBOUND_AGENT | Case queue, case detail, bookmarks, Analytics (own queue) |
| `OUT002` | Outbound Agent 2 | Outbound North | OUTBOUND_AGENT | Same as OUT001 |
| `OUT003` | Outbound Agent 3 | Outbound South | OUTBOUND_AGENT | Same as OUT001 (different team) |
| `SUP001` | Outbound Supervisor 1 | Outbound North | OUTBOUND_AGENT, OUTBOUND_SUPERVISOR | Queue for all teams, **reassign**, Analytics (organisation) |
| `BUS001` | Business Analyst 1 | Business | BUSINESS_ANALYST | Analytics, Audit & export (masked data) |
| `AUD001` | Business Auditor 1 | Business | BUSINESS_ANALYST, BUSINESS_AUDITOR | Analytics, Audit & export **with customer details** |

### Customers (sign in with the mobile number — `9800000001` or `+919800000001` both work)

| Mobile | Customer | Account | Plan(s) | Bills | Good for showing |
|---|---|---|---|---|---|
| `+919800000001` | Asha Rao (CUST-D-0001) | ACC-D-0001, active | Postpaid 399 | all paid | many service requests, payment history |
| `+919800000002` | Vikram Singh (CUST-D-0002) | ACC-D-0002, active | Smart 199 | INV-D-0101 open ₹199 | pay a bill |
| `+919800000003` | Meera Iyer (CUST-D-0003) | ACC-D-0003, active | Smart 299 | INV-D-0201 open ₹299 | plan change, promotions |
| `+919800000004` | Rahul Mehta (CUST-D-0004) | ACC-D-0004, active | Postpaid 599 + Smart 199 (2 numbers) | INV-D-0302 open ₹798 | multiple subscriptions, OTT promotion |
| `+919800000005` | Kavya Nair (CUST-D-0005) | ACC-D-0005, active | Smart 299 | 2 open bills | choosing which bill to pay |

Customers without a portal login (reachable by inbound agents):

| Mobile | Customer | Account state | Use |
|---|---|---|---|
| `+919800000006` | Nikhil Verma (CUST-D-0006) | **Suspended — non-payment** (2 numbers) | **Temporary reactivation** (IN002) |
| `+919800000007` | Farah Khan (CUST-D-0007) | **Suspended — fraud** | Reactivation is refused (not eligible) |
| `+919800000008` | Arjun Das (CUST-D-0008) | active | Simple lookup |
| `+919800000050` | `=1+1` (CUST-D-0050) | active, 61 analytics cases | Business reports; the name tests CSV-formula injection protection |

Plans: Smart 199 / 299 / 449 (prepaid), Postpaid 349 (legacy) / 399 / 599. Promotions: Extra 10 GB, Free streaming upgrade, Festive bonus.

## 7. Demo script — functionality to test and present

Times are shown in India Standard Time (IST); lists default to the last 3 months. Every screen has loading, empty and error
states, and every action is permission-checked on the server (try opening another role's URL: you get "not allowed").

### 7.1 Sign-in and navigation (slice 01)
1. Sign in as `9800000001` (10 digits) → you land on the customer home. Sign out.
2. Sign in as `IN001`, then `OUT001`, then `BUS001`: each sees only their own sidebar sections.
3. Wrong password → "Invalid username or password". Several wrong attempts → rate-limit message with a countdown.
4. As `IN001`, open http://localhost:8080/analytics → "not allowed" page.

### 7.2 Customer portal (slice 02) — `9800000002` / `9800000003` / `9800000004`
1. **Home**: plan, current bill, quick links.
2. **Profile**: edit alias; add/verify an email or secondary number (OTP `123456`).
3. **My plan**: compare plans, get a quote, change plan (effective next cycle).
4. **Promotions**: eligible offers; claim one (e.g. Extra 10 GB).
5. **Service requests**: create a request (category, description, preferred contact) → reference `SR-…`; open it to follow its status.
6. **Pay bill** (`9800000002`): choose the open bill → mock gateway page → **Pay** (or fail/cancel) → payment status → **Receipt** (printable). **Payment history** lists it.

### 7.3 Inbound workspace (slice 03) — `IN001`, `IN002`
1. **Customer search**: search `9800000004` → match with masked name and number.
2. **Identity check**: verify with OTP `123456` (sent to the customer's number) → the customer workspace opens.
3. **Overview / Billing**: subscriptions, bills, payments.
4. **Cases**: the customer's cases; **New request** on the customer's behalf (severity derived from the category; override needs a reason).
5. **Temporary reactivation** (sign in as `IN002`): search `9800000006` (suspended for non-payment) → verify → **Reactivation** → choose hours (≤ policy), reason → submit → restored for the period, shown on the workspace. Try `9800000007` (fraud) → not eligible with the reason.

### 7.4 Outbound workspace (slice 04) — `OUT001`, `OUT003`, `SUP001`
1. **Case queue**: summary tiles (new, open, in progress, pending, resolved, closed, critical, overdue) act as filters; filters for dates, status, severity, category, assignee, mobile, case ID; sort and paging.
2. **Claim** an unassigned case → it moves to "Assigned to me". A second agent claiming the same case gets "already claimed".
3. **Case detail**: timeline; change status (In progress → Pending customer → Resolved with remarks); add a public or internal note.
4. **Supervisor** (`SUP001`): reassign a case to another agent with a reason.
5. **Bookmarks**: bookmark a case; when someone else changes it, the queue shows "bookmarked case updated".
6. Resolved cases close automatically after the verification window (a background job); a closed case can be reopened within 7 days.

### 7.5 Business analytics and audit (slice 05) — `BUS001`, `AUD001`, `OUT003`
1. **Analytics** (`BUS001`): period picker (Today, Yesterday, Last 7 / 30 days, Custom); six tiles — Created, Open, Resolved, Closed, Critical, Overdue — each with its definition; "Updated … IST · Scope: Organisation".
2. **Charts**: "Opened vs closed per day" and "Open cases at end of day" (today drawn dashed, "in progress"); "Cases by category and severity". Switch any chart to **Table** for the accessible view.
3. **Drill-down**: click the **Overdue** tile → Audit list filtered to the same cases; the total equals the tile. Table cells drill too.
4. **Partial/empty data**: Custom range 1–31 Jan 2025 → "no data before 1 Jul 2026" notice and empty charts.
5. **Audit & export** (`BUS001`): filters (period, category, severity, type, status, "which cases"), sort, paging; contact numbers masked; no customer names. Open a case (e.g. **SR-20261124-900507**) → lifecycle and full history (assignment and status changes with names).
6. **Customer details** (`AUD001`): the list shows the Customer column and a "your views are logged" notice; the case history shows reasons/remarks marked "may contain personal data".
7. **Export CSV**: `BUS001` → masked file downloads (`cases_<from>_<to>_<time>.csv`). `AUD001` → tick "Include customer details" → confirm step → file has 4 extra columns. Open it in Excel: the customer `=1+1` appears as `'=1+1` (formula injection blocked). More than 10 exports in an hour → "Export limit reached" with a countdown.
8. **Operational view** (`OUT003`): Analytics appears under Operations with "Scope: Your queue"; the Created tile opens the outbound queue; Resolved/Closed tiles are not links.
9. **Audit trail**: every export, every view of customer details and every denied access is recorded in `audit_events` (who, when, filters, row count).

## 8. Troubleshooting

| Problem | Fix |
|---|---|
| `Port 3306 is already allocated` | Stop the local MySQL service, or change the left port in `docker-compose.yml` and `DB_URL` in `.env` |
| `Port 8080 already in use` | Add `--server.port=8081` to the `java -jar` command (and use `--app.payment.return-url-base=http://localhost:8081`) |
| `Validate failed: Migrations have failed validation` / checksum mismatch | Reset: `docker compose down -v && docker compose up -d`, then step 4 again |
| Restore script: `Access denied` | `.env` passwords differ from the ones the volume was created with → `docker compose down -v` and start again |
| After paying, the browser opens `localhost:5173` | Start the app with `--app.payment.return-url-base=http://localhost:8080` (step 5.3) |
| `npm` / esbuild errors on Windows | Always build the frontend with `bash scripts/check-frontend.sh ci build` (it runs in Docker) |
| Maven build hangs | Stop it, then run again; once dependencies are cached, `./mvnw -o -Pfrontend -DskipTests package` builds offline |
| Low memory | Close other apps; the app runs with `-Xmx512m` |
| Can't sign in as a customer with `CUS001` | Customer usernames are **mobile numbers** (section 6) |

## 9. Project structure and documentation

```
backend/    Spring Boot 3.5, Java 21 — modules: identity, customer, catalog, servicecase, payment, reactivation,
            notification, analytics, audit, common; Flyway migrations + dev seeds in src/main/resources/db
frontend/   React 19 + TypeScript + Vite + Tailwind; TanStack Query, Zustand, React Hook Form + Zod, Recharts
docs/       brd/ (requirements), adr/ (decisions), design/<slice>/ (approved designs + OpenAPI contracts),
            slices/<slice>/ (status, reviews), requirements/traceability.md, testing/test-plan.md
deploy/     dev-data/ (demo database snapshot)
scripts/    check-backend.sh, check-frontend.sh, check-docs.sh, restore-dev-data.sh
```

- Business requirements: [`docs/brd/brd.md`](docs/brd/brd.md) · Architecture decisions: [`docs/adr/`](docs/adr/)
- Designs (the contract for every build): [`docs/design/`](docs/design/) · API contracts: `docs/design/*/openapi.yaml`
- Requirement coverage: [`docs/requirements/traceability.md`](docs/requirements/traceability.md) · Test plan: [`docs/testing/test-plan.md`](docs/testing/test-plan.md)

### How it was built (workflow)

For every BRD delivery phase (slice):

```
backend design ──► approve ──► backend build ──► review ──► PR ──► merge
frontend design ─► approve ──► frontend build ─► review ──► PR ──► merge
```

No code is written without an approved design. Each step has its own branch from a fresh `main`
(`design/NN-*`, `slice/NN-<name>-be`, `slice/NN-<name>-fe`), and a person approves every merge.

### Security notes for the demo

All passwords, the OTP code `123456`, the mock payment gateway and the database snapshot are **development data only**.
The `prod` profile refuses to start with any mock enabled. Do not reuse these values outside a local demo.
